import "server-only";

import { analyzeArticle, ANALYSIS_MODEL } from "@/lib/ai/analyze-article";
import { ANALYSIS_DISCLAIMER } from "@/lib/ai/schema";
import type {
  AnalysisFailureReason,
  AnalysisSummary,
  AnalyzeOptions,
  ArticleAnalysisResult,
} from "@/lib/pipeline/types";
import {
  countPendingArticles,
  getPendingArticles,
  saveAnalysis,
  type PendingArticle,
} from "@/lib/supabase/queries/articles";
import { createLog } from "@/lib/supabase/queries/logs";

/**
 * The AI analysis pipeline (AGENTS.md §19).
 *
 * `runAnalysis` is the whole engine, and it is deliberately independent of how
 * it was triggered: §18's `/api/cron/pipeline` will call this exact function
 * after processing scheduled results, with no options at all. Nothing here knows
 * about HTTP, and nothing here builds a prompt — `lib/ai/analyze-article.ts`
 * owns the model, `lib/supabase/queries/articles.ts` owns the SQL.
 *
 * Logging follows §19 rules 7-9: neat console progress during the run, per-batch
 * counts, and a final summary object. Unlike the scrape pipeline's `RunLogger`,
 * only the summary is persisted — a 37-article backfill would otherwise write
 * dozens of `logs` rows saying nothing a reader of the summary does not already
 * know.
 */

/** §19: "Process in configurable batches." Batching exists to avoid timeouts. */
export const DEFAULT_ANALYSIS_BATCH_SIZE = 5;

/** Ceiling on a batch, whether it came from the env or the request body. */
export const MAX_ANALYSIS_BATCH_SIZE = 20;

/**
 * Resolves the batch size from the request, then `ANALYSIS_BATCH_SIZE`, then the
 * default. A malformed env value warns and falls back rather than failing the
 * run — a typo in `.env.local` should not cost a backfill.
 */
export function resolveBatchSize(requested?: number): number {
  if (requested !== undefined) {
    return requested;
  }

  const configured = process.env.ANALYSIS_BATCH_SIZE;

  if (configured === undefined || configured.trim() === "") {
    return DEFAULT_ANALYSIS_BATCH_SIZE;
  }

  const parsed = Number(configured);

  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_ANALYSIS_BATCH_SIZE
  ) {
    console.warn(
      `[analyze] ANALYSIS_BATCH_SIZE="${configured}" is not an integer between 1 and ${MAX_ANALYSIS_BATCH_SIZE}; using ${DEFAULT_ANALYSIS_BATCH_SIZE}.`,
    );
    return DEFAULT_ANALYSIS_BATCH_SIZE;
  }

  return parsed;
}

function tally(
  reasons: Partial<Record<AnalysisFailureReason, number>>,
  reason: AnalysisFailureReason,
): void {
  reasons[reason] = (reasons[reason] ?? 0) + 1;
}

/** Keeps a title readable in a terminal without losing which article it is. */
function short(title: string): string {
  return title.length > 70 ? `${title.slice(0, 69)}…` : title;
}

/**
 * Analyzes one article end to end: model call, then write.
 *
 * Never throws for anything the run should survive. The single exception is a
 * missing `OPENAI_API_KEY`, which `analyzeArticle` raises — that is a
 * configuration fault affecting every article, and failing 37 times in a row
 * would be worse than stopping.
 */
async function analyzeOne(
  article: PendingArticle,
): Promise<ArticleAnalysisResult> {
  const base = { articleId: article.id, title: article.title };

  if (!article.rawText.trim()) {
    return {
      ...base,
      status: "failed",
      reason: "missing-text",
      message: "stored article has no body text",
    };
  }

  const result = await analyzeArticle({
    id: article.id,
    title: article.title,
    sourceName: article.sourceName,
    publishedAt: article.publishedAt,
    rawText: article.rawText,
  });

  if (!result.ok) {
    return {
      ...base,
      status: "failed",
      reason: result.reason,
      message: result.message,
    };
  }

  if (result.truncated) {
    console.info(
      `[analyze] article-truncated — ${short(article.title)}: body trimmed for the prompt`,
    );
  }

  const { analysis } = result;

  const saved = await saveAnalysis(article.id, {
    article_id: article.id,
    summary: analysis.summary,
    sentiment_score: analysis.sentimentScore,
    sentiment_label: analysis.sentimentLabel,
    bias_score: analysis.biasScore,
    bias_label: analysis.biasLabel,
    left_percentage: analysis.leftPercentage,
    center_percentage: analysis.centerPercentage,
    right_percentage: analysis.rightPercentage,
    confidence: analysis.confidence,
    framing_notes: analysis.framingNotes,
    loaded_terms: analysis.loadedTerms,
    disclaimer: ANALYSIS_DISCLAIMER,
    model: ANALYSIS_MODEL,
  });

  switch (saved.status) {
    case "saved":
      return { ...base, status: "analyzed", reason: null, message: null };
    case "duplicate":
      return { ...base, status: "skipped", reason: null, message: null };
    case "insert-failed":
      return {
        ...base,
        status: "failed",
        reason: "insert-failed",
        message: saved.message,
      };
    case "update-failed":
      return {
        ...base,
        status: "failed",
        reason: "update-failed",
        message: saved.message,
      };
  }
}

/**
 * Runs the analysis pipeline.
 *
 * With no options it processes **every** pending article, batch after batch,
 * until none remain — §19 is explicit that the default must not be capped at 10,
 * nor hardcoded to the latest scrape, to specific ids, or to specific sources.
 * `limit`, `articleIds`, and `batchSize` narrow that only when a caller asks.
 */
export async function runAnalysis(
  options: AnalyzeOptions = {},
): Promise<AnalysisSummary> {
  const startedAt = Date.now();
  const batchSize = resolveBatchSize(options.batchSize);
  const { limit, articleIds } = options;

  const pending = await countPendingArticles();

  console.info(
    `[analyze] analysis-started — ${pending} article(s) pending, batch size ${batchSize}, model ${ANALYSIS_MODEL}` +
      (limit !== undefined ? `, limit ${limit}` : "") +
      (articleIds !== undefined ? `, ${articleIds.length} id(s) selected` : ""),
  );

  const articles: ArticleAnalysisResult[] = [];
  const failureReasons: Partial<Record<AnalysisFailureReason, number>> = {};
  let analyzed = 0;
  let skipped = 0;
  let failed = 0;
  let batches = 0;

  while (limit === undefined || articles.length < limit) {
    const remaining =
      limit === undefined ? batchSize : Math.min(batchSize, limit - articles.length);

    const batch = await getPendingArticles({
      limit: remaining,
      articleIds,
    });

    if (batch.length === 0) {
      break;
    }

    batches += 1;
    let batchAnalyzed = 0;
    let batchSkipped = 0;
    let batchFailed = 0;

    // Sequential inside a batch: it keeps the terminal readable, keeps a
    // backfill clear of provider rate limits, and makes each per-article line
    // mean something.
    for (const article of batch) {
      const result = await analyzeOne(article);
      articles.push(result);

      switch (result.status) {
        case "analyzed":
          analyzed += 1;
          batchAnalyzed += 1;
          console.info(`[analyze] article-analyzed — ${short(article.title)}`);
          break;
        case "skipped":
          skipped += 1;
          batchSkipped += 1;
          console.info(
            `[analyze] article-skipped — ${short(article.title)}: already analyzed`,
          );
          break;
        case "failed":
          failed += 1;
          batchFailed += 1;
          tally(failureReasons, result.reason ?? "model-error");
          console.warn(
            `[analyze] article-failed — ${short(article.title)} (${result.reason}): ${result.message}`,
          );
          break;
      }
    }

    // §19 rule 7: analyzed / skipped / failed per batch.
    console.info(
      `[analyze] batch-complete — batch ${batches}: ${batchAnalyzed} analyzed, ${batchSkipped} skipped, ${batchFailed} failed`,
    );

    // A batch where nothing moved means the next query returns the same rows —
    // the loop would spin forever. Stop and let the summary show the failures.
    if (batchAnalyzed === 0 && batchSkipped === 0) {
      console.warn(
        "[analyze] batch-stalled — no article in this batch was saved; stopping early",
      );
      break;
    }
  }

  const summary: AnalysisSummary = {
    // A run where there was work and every article failed is a failed run; a
    // partial failure is not. Same rule the scrape summary uses.
    status: articles.length > 0 && failed === articles.length ? "failed" : "completed",
    pending,
    analyzed,
    skipped,
    failed,
    batches,
    durationMs: Date.now() - startedAt,
    failureReasons,
    articles,
  };

  console.info("[analyze] summary", summary);

  // One durable row per run (§19 rule 9). `createLog` reports its own failures
  // and returns false rather than throwing, so this cannot take a run down.
  await createLog({
    level: summary.status === "failed" ? "error" : "info",
    stage: "analyze",
    event: "analyze.summary",
    message: `${summary.analyzed} analyzed, ${summary.skipped} skipped, ${summary.failed} failed across ${summary.batches} batch(es) in ${summary.durationMs}ms`,
    context: JSON.parse(JSON.stringify(summary)),
  });

  return summary;
}
