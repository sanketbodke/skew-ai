import "server-only";

import { analyzeArticle, ANALYSIS_MODEL } from "@/lib/ai/analyze-article";
import { classifyTopics } from "@/lib/ai/classify-topics";
import { embedArticle, EMBEDDING_MODEL } from "@/lib/ai/embed-article";
import { ANALYSIS_DISCLAIMER } from "@/lib/ai/schema";
import type {
  AnalysisFailureReason,
  AnalysisSummary,
  AnalyzeOptions,
  ArticleAnalysisResult,
} from "@/lib/pipeline/types";
import {
  countAnalysesMissingEmbedding,
  countAnalysesMissingTopics,
  countPendingArticles,
  getAnalysesMissingEmbedding,
  getAnalysesMissingTopics,
  getPendingArticles,
  saveAnalysis,
  saveEmbedding,
  saveTopics,
  type PendingArticle,
} from "@/lib/supabase/queries/articles";
import { createLog } from "@/lib/supabase/queries/logs";

/**
 * The AI analysis pipeline (AGENTS.md §19 and §20).
 *
 * `runAnalysis` is the whole engine, and it is deliberately independent of how
 * it was triggered: §18's `/api/cron/pipeline` will call this exact function
 * after processing scheduled results, with no options at all. Nothing here knows
 * about HTTP, and nothing here builds a prompt — `lib/ai/analyze-article.ts` and
 * `lib/ai/embed-article.ts` own the models, `lib/supabase/queries/articles.ts`
 * owns the SQL.
 *
 * A run has three phases:
 *
 *   1. **Analysis** — the §19 loop over pending articles, which also embeds and
 *      topic-tags each one so a fresh article is complete in a single pass.
 *   2. **Embedding backfill** — §20's repair pass over analyses that have no
 *      vector yet.
 *   3. **Topic backfill** — the same repair pass for analyses written before the
 *      topic vocabulary existed.
 *
 * Neither backfill is optional garnish. §20 claims rows with a null embedding
 * "will automatically be picked up" by the §19 LEFT JOIN pending check, and they
 * will not: that check matches articles with *no* analysis row, so an analysis
 * row with a null embedding — or an empty `topics` array — is excluded by
 * definition. Every article analyzed before pgvector landed needs phase 2, every
 * article analyzed before topics landed needs phase 3, and so does anything whose
 * call just failed in phase 1.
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
 * Analyzes one article end to end: both model calls, then one write.
 *
 * The analysis and the embedding run concurrently. They are different providers
 * with separate rate limits, so serialising them would only add latency, and
 * neither depends on the other's output.
 *
 * An embedding failure does **not** fail the article. The analysis is still
 * written and stays correct; only `analyzed_at` is withheld, which keeps the
 * article off the site until `backfillEmbeddings` supplies the vector. Losing a
 * good analysis over a transient embedding error would be the worse trade.
 *
 * Never throws for anything the run should survive. The single exception is a
 * missing API key, which both model modules raise — a configuration fault
 * affecting every article, where failing 37 times in a row is worse than
 * stopping.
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

  const [result, embedded] = await Promise.all([
    analyzeArticle({
      id: article.id,
      title: article.title,
      sourceName: article.sourceName,
      publishedAt: article.publishedAt,
      rawText: article.rawText,
    }),
    embedArticle({ title: article.title, rawText: article.rawText }),
  ]);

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

  const saved = await saveAnalysis(
    article.id,
    {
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
      topics: analysis.topics,
      disclaimer: ANALYSIS_DISCLAIMER,
      model: ANALYSIS_MODEL,
    },
    embedded.ok ? embedded.embedding : null,
  );

  switch (saved.status) {
    case "saved":
      return { ...base, status: "analyzed", reason: null, message: null };
    case "saved-without-embedding":
      return {
        ...base,
        status: "analyzed-without-embedding",
        reason: "embedding-failed",
        // `saved-without-embedding` is only reachable when the embedding failed,
        // so the failure branch always holds the reason.
        message: embedded.ok ? "embedding missing" : embedded.message,
      };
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

/** What one backfill pass did. Counts feed straight into the run summary. */
interface BackfillResult {
  backfilled: number;
  failed: number;
  batches: number;
}

/**
 * AGENTS.md §20's embedding backfill — phase 2 of a run.
 *
 * Walks `article_analyses` rows with a null embedding, embeds each from the same
 * `title + raw_text` formula phase 1 uses (that shared formula is what keeps the
 * two populations of vectors comparable), and writes it. `saveEmbedding` also
 * releases any article that was withheld for want of a vector.
 *
 * Batched like phase 1, with the same stalled-batch guard: a batch where nothing
 * was written means the next query returns the same rows, so the loop would spin
 * forever. Stop and let the summary show why.
 */
async function backfillEmbeddings(
  batchSize: number,
  failureReasons: Partial<Record<AnalysisFailureReason, number>>,
): Promise<BackfillResult> {
  const result: BackfillResult = { backfilled: 0, failed: 0, batches: 0 };

  for (;;) {
    const batch = await getAnalysesMissingEmbedding({ limit: batchSize });

    if (batch.length === 0) {
      break;
    }

    result.batches += 1;
    let batchSaved = 0;

    for (const row of batch) {
      const embedded = await embedArticle({
        title: row.title,
        rawText: row.rawText,
      });

      if (!embedded.ok) {
        result.failed += 1;
        tally(failureReasons, "embedding-failed");
        console.warn(
          `[analyze] embedding-failed — ${short(row.title)}: ${embedded.message}`,
        );
        continue;
      }

      const saved = await saveEmbedding(row.articleId, embedded.embedding);

      if (saved.status !== "saved") {
        result.failed += 1;
        tally(failureReasons, "embedding-update-failed");
        console.warn(
          `[analyze] embedding-write-failed — ${short(row.title)} (${saved.status}): ${saved.message}`,
        );
        continue;
      }

      result.backfilled += 1;
      batchSaved += 1;
      console.info(`[analyze] article-embedded — ${short(row.title)}`);
    }

    console.info(
      `[analyze] backfill-batch-complete — batch ${result.batches}: ${batchSaved} embedded, ${batch.length - batchSaved} failed`,
    );

    if (batchSaved === 0) {
      console.warn(
        "[analyze] backfill-stalled — no embedding in this batch was saved; stopping early",
      );
      break;
    }
  }

  return result;
}

/**
 * The topic backfill — phase 3 of a run.
 *
 * Structurally identical to `backfillEmbeddings`, and here for the same reason:
 * every analysis written before the topic vocabulary existed has `topics = '{}'`,
 * and §19's pending check matches articles with *no* analysis row, so it will
 * never revisit them. Without this pass the topic rail would filter the whole
 * back catalogue down to nothing.
 *
 * Uses `classifyTopics`, not a full re-analysis: the question missing from those
 * rows is "what is this about", and asking the other one again would spend ~1200
 * output tokens to overwrite a good analysis with a differently-worded one.
 *
 * A failure here is the mildest in the pipeline — the article keeps its analysis
 * and stays on the site, it is just missing from the filtered views — so nothing
 * in here touches `analyzed_at` or flips the run status.
 *
 * Same stalled-batch guard as phase 2: a batch where nothing was written means
 * the next query returns the same rows, and the loop would spin forever.
 */
async function backfillTopics(
  batchSize: number,
  failureReasons: Partial<Record<AnalysisFailureReason, number>>,
): Promise<BackfillResult> {
  const result: BackfillResult = { backfilled: 0, failed: 0, batches: 0 };

  for (;;) {
    const batch = await getAnalysesMissingTopics({ limit: batchSize });

    if (batch.length === 0) {
      break;
    }

    result.batches += 1;
    let batchSaved = 0;

    for (const row of batch) {
      const classified = await classifyTopics({
        id: row.articleId,
        title: row.title,
        rawText: row.rawText,
      });

      if (!classified.ok) {
        result.failed += 1;
        tally(failureReasons, "topics-failed");
        console.warn(
          `[analyze] topics-failed — ${short(row.title)}: ${classified.message}`,
        );
        continue;
      }

      const saved = await saveTopics(row.articleId, classified.topics);

      if (saved.status !== "saved") {
        result.failed += 1;
        tally(failureReasons, "topics-update-failed");
        console.warn(
          `[analyze] topics-write-failed — ${short(row.title)}: ${saved.message}`,
        );
        continue;
      }

      result.backfilled += 1;
      batchSaved += 1;
      console.info(
        `[analyze] article-classified — ${short(row.title)}: ${classified.topics.join(", ")}`,
      );
    }

    console.info(
      `[analyze] topics-batch-complete — batch ${result.batches}: ${batchSaved} classified, ${batch.length - batchSaved} failed`,
    );

    if (batchSaved === 0) {
      console.warn(
        "[analyze] topics-backfill-stalled — no topics in this batch were saved; stopping early",
      );
      break;
    }
  }

  return result;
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
    `[analyze] analysis-started — ${pending} article(s) pending, batch size ${batchSize}, model ${ANALYSIS_MODEL}, embedding model ${EMBEDDING_MODEL}` +
      (limit !== undefined ? `, limit ${limit}` : "") +
      (articleIds !== undefined ? `, ${articleIds.length} id(s) selected` : ""),
  );

  const articles: ArticleAnalysisResult[] = [];
  const failureReasons: Partial<Record<AnalysisFailureReason, number>> = {};
  let analyzed = 0;
  let skipped = 0;
  let failed = 0;
  let batches = 0;
  let embedded = 0;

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
    let batchEmbedded = 0;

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
          embedded += 1;
          batchEmbedded += 1;
          console.info(`[analyze] article-analyzed — ${short(article.title)}`);
          break;
        case "analyzed-without-embedding":
          // Counted as analyzed: the analysis is stored and correct. It is the
          // article's release to the site that is deferred, not its analysis.
          analyzed += 1;
          batchAnalyzed += 1;
          tally(failureReasons, "embedding-failed");
          console.warn(
            `[analyze] embedding-pending — ${short(article.title)}: analysis saved, embedding failed (${result.message}); the backfill pass will retry it`,
          );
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

    // §19 rule 7: analyzed / skipped / failed per batch, plus the §20 count.
    console.info(
      `[analyze] batch-complete — batch ${batches}: ${batchAnalyzed} analyzed (${batchEmbedded} embedded), ${batchSkipped} skipped, ${batchFailed} failed`,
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

  // Phase 2 — the §20 embedding backfill.
  //
  // Skipped for a targeted run: `articleIds` means "analyze exactly these", and
  // quietly embedding the rest of the table would make a scoped call do unscoped
  // work. A full run repairs everything, which is what §20 needs.
  let backfill: BackfillResult = { backfilled: 0, failed: 0, batches: 0 };

  if (articleIds === undefined) {
    console.info("[analyze] backfill-started — embedding analyses with no vector");
    backfill = await backfillEmbeddings(batchSize, failureReasons);
    console.info(
      `[analyze] backfill-complete — ${backfill.backfilled} embedded, ${backfill.failed} failed across ${backfill.batches} batch(es)`,
    );
  }

  // Phase 3 — the topic backfill. Skipped for a targeted run for the same reason
  // phase 2 is: `articleIds` means "analyze exactly these".
  let topicsBackfill: BackfillResult = { backfilled: 0, failed: 0, batches: 0 };

  if (articleIds === undefined) {
    console.info("[analyze] topics-backfill-started — classifying analyses with no topics");
    topicsBackfill = await backfillTopics(batchSize, failureReasons);
    console.info(
      `[analyze] topics-backfill-complete — ${topicsBackfill.backfilled} classified, ${topicsBackfill.failed} failed across ${topicsBackfill.batches} batch(es)`,
    );
  }

  // Read after every phase, so these are what is actually left, not estimates.
  const [embeddingsPending, topicsPending] = await Promise.all([
    countAnalysesMissingEmbedding(),
    countAnalysesMissingTopics(),
  ]);

  const summary: AnalysisSummary = {
    // A run where there was work and every article failed is a failed run; a
    // partial failure is not. Same rule the scrape summary uses. Backfill
    // failures do not flip the status: they leave correct analyses in place and
    // the next run retries them.
    status: articles.length > 0 && failed === articles.length ? "failed" : "completed",
    pending,
    analyzed,
    skipped,
    failed,
    batches,
    embedded,
    backfilled: backfill.backfilled,
    embeddingsPending,
    topicsBackfilled: topicsBackfill.backfilled,
    topicsPending,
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
    message: `${summary.analyzed} analyzed, ${summary.skipped} skipped, ${summary.failed} failed across ${summary.batches} batch(es); ${summary.backfilled} embedding(s) backfilled, ${summary.embeddingsPending} still pending; ${summary.topicsBackfilled} analysis/analyses classified, ${summary.topicsPending} still untagged — ${summary.durationMs}ms`,
    context: JSON.parse(JSON.stringify(summary)),
  });

  return summary;
}
