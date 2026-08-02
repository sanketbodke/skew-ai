import "server-only";

import {
  RENDER_FIXABLE_REASONS,
  type HomepageHtmlProvider,
  type RejectionReason,
  type ScrapeOptions,
  type ScrapeSummary,
  type SourceResult,
} from "@/lib/pipeline/types";
import { parseArticle } from "@/lib/scraping/article";
import { isLikelyArticleUrl } from "@/lib/scraping/candidate-url";
import { extractCandidateLinks } from "@/lib/scraping/extract";
import { fetchHtml } from "@/lib/scraping/oxylabs";
import {
  articleUrlsExist,
  insertArticle,
} from "@/lib/supabase/queries/articles";
import { createLog } from "@/lib/supabase/queries/logs";
import type { Source } from "@/lib/supabase/types";

/**
 * The scrape-to-insert pipeline (AGENTS.md §9), plus the manual run wrapper
 * (§16).
 *
 * `scrapeSource` is the shared engine. It takes its homepage HTML from a
 * `HomepageHtmlProvider` rather than calling Oxylabs itself, which is what lets
 * §18 scheduler processing reuse this file unchanged: the scheduler passes a
 * provider backed by completed Oxylabs job results and inherits the identical
 * extraction, filtering, dedupe, validation, cleanup, insert, and logging. §9
 * requires exactly that — the two modes "differ only in how they are triggered
 * and where the homepage HTML comes from".
 */

/** §16: up to 5 valid articles per source unless the caller says otherwise. */
export const DEFAULT_LIMIT_PER_SOURCE = 5;

/** Hard ceiling on a caller-supplied limit, so one request cannot run away. */
export const MAX_LIMIT_PER_SOURCE = 20;

/**
 * A homepage yielding fewer candidates than this is assumed to be lazy-loading
 * its story cards, and earns one `render: "html"` retry.
 */
export const MIN_CANDIDATES_BEFORE_RENDER = 5;

/** Detail pages fetched at once within a single source. */
export const DETAIL_CONCURRENCY = 3;

/**
 * How many detail pages we are willing to scrape to find `limitPerSource` valid
 * articles. Rejections are normal, so the pipeline needs headroom above the
 * target — but not unbounded headroom, since every attempt is a paid request.
 */
const DETAIL_ATTEMPT_MULTIPLIER = 4;

/** The manual-mode provider: fetch the stored homepage URL live via Oxylabs. */
export const oxylabsHomepageProvider: HomepageHtmlProvider = {
  supportsRender: true,
  async getHomepageHtml(source, options) {
    const page = await fetchHtml(source.listing_url, { render: options.render });
    return { html: page.html, rendered: page.rendered };
  },
};

/**
 * Console + `logs` table. §9 requires both: the console is for watching a run,
 * the table for auditing past ones.
 *
 * Exported because `scrapeSource` takes one, and §18 will construct its own
 * with a `schedule` stage.
 */
export class RunLogger {
  private readonly stage: string;

  constructor(stage: string) {
    this.stage = stage;
  }

  info(event: string, message: string, context?: Record<string, unknown>): void {
    console.info(`[${this.stage}] ${event} — ${message}`);
    void this.persist("info", event, message, context);
  }

  warn(event: string, message: string, context?: Record<string, unknown>): void {
    console.warn(`[${this.stage}] ${event} — ${message}`);
    void this.persist("warn", event, message, context);
  }

  error(event: string, message: string, context?: Record<string, unknown>): void {
    console.error(`[${this.stage}] ${event} — ${message}`);
    void this.persist("error", event, message, context);
  }

  private async persist(
    level: "info" | "warn" | "error",
    event: string,
    message: string,
    context?: Record<string, unknown>,
  ): Promise<void> {
    // `createLog` reports its own failures and returns false rather than
    // throwing, so logging can never take a run down with it. Deliberately not
    // wrapped in a second try/catch, which would hide real errors.
    await createLog({
      level,
      stage: this.stage,
      event,
      message,
      context: context ? JSON.parse(JSON.stringify(context)) : null,
    });
  }
}

function emptyResult(source: Source): SourceResult {
  return {
    sourceId: source.id,
    sourceName: source.name,
    candidatesFound: 0,
    candidatesRejected: 0,
    duplicatesSkipped: 0,
    detailPagesScraped: 0,
    articlesInserted: 0,
    articlesRejected: 0,
    articlesFailed: 0,
    rejectionReasons: {},
    error: null,
  };
}

function tally(
  reasons: Partial<Record<RejectionReason, number>>,
  reason: RejectionReason,
): void {
  reasons[reason] = (reasons[reason] ?? 0) + 1;
}

/** Keeps candidates that pass the §12 check; tallies why the rest were dropped. */
function filterCandidates(
  candidates: string[],
  source: Source,
  reasons: Partial<Record<RejectionReason, number>>,
): string[] {
  const kept: string[] = [];

  for (const candidate of candidates) {
    const check = isLikelyArticleUrl(candidate, source);

    if (check.ok) {
      kept.push(candidate);
    } else {
      tally(reasons, check.reason);
    }
  }

  return kept;
}

type DetailOutcome =
  | { kind: "inserted" }
  | { kind: "duplicate" }
  | { kind: "rejected"; reason: RejectionReason }
  | { kind: "failed"; message: string };

/**
 * Scrapes, validates, and inserts one article detail page.
 *
 * The adaptive-render retry lives here: a page rejected for a reason rendering
 * could plausibly fix (missing image, missing date, thin body) is re-fetched
 * once with `render: "html"`. Structural rejections — bad URL shape, generic
 * title, canonical pointing at a listing page — are never retried, because
 * running the JavaScript cannot change any of them.
 */
async function scrapeDetailPage(
  url: string,
  source: Source,
  logger: RunLogger,
): Promise<DetailOutcome> {
  try {
    let page = await fetchHtml(url);
    let result = parseArticle(page.html, url, source);

    if (!result.ok && RENDER_FIXABLE_REASONS.includes(result.reason)) {
      logger.info(
        "detail-render-retry",
        `${source.name}: retrying ${url} rendered (${result.reason})`,
      );
      page = await fetchHtml(url, { render: true });
      result = parseArticle(page.html, url, source);
    }

    if (!result.ok) {
      return { kind: "rejected", reason: result.reason };
    }

    const { article } = result;

    const outcome = await insertArticle({
      source_id: source.id,
      url,
      canonical_url: article.canonicalUrl,
      title: article.title,
      image_url: article.imageUrl,
      published_at: article.publishedAt,
      raw_text: article.rawText,
      // §19 sets this once an analysis row exists. Until then the article is
      // stored but invisible on the site.
      analyzed_at: null,
    });

    if (!outcome.inserted) {
      return { kind: "duplicate" };
    }

    return { kind: "inserted" };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    return { kind: "failed", message };
  }
}

/**
 * Runs §9 steps 3–9 for one source. Steps 1–2 (source selection and obtaining
 * homepage HTML) belong to the caller and the provider.
 *
 * Exported so §18 can drive it with a scheduler-backed provider.
 */
export async function scrapeSource(
  source: Source,
  limitPerSource: number,
  provider: HomepageHtmlProvider,
  logger: RunLogger,
): Promise<SourceResult> {
  const result = emptyResult(source);

  logger.info("source-start", `${source.name} (${source.listing_url})`);

  let homepage = await provider.getHomepageHtml(source, { render: false });
  logger.info(
    "homepage-fetched",
    `${source.name}: ${homepage.html.length} bytes${homepage.rendered ? " (rendered)" : ""}`,
  );

  let candidates = extractCandidateLinks(homepage.html, source);
  let kept = filterCandidates(candidates, source, result.rejectionReasons);

  // Adaptive render, homepage half: too few candidates usually means the story
  // cards are injected by JavaScript that a plain fetch never ran.
  if (
    kept.length < MIN_CANDIDATES_BEFORE_RENDER &&
    !homepage.rendered &&
    provider.supportsRender
  ) {
    logger.info(
      "homepage-render-retry",
      `${source.name}: only ${kept.length} candidates, retrying rendered`,
    );
    homepage = await provider.getHomepageHtml(source, { render: true });
    result.rejectionReasons = {};
    candidates = extractCandidateLinks(homepage.html, source);
    kept = filterCandidates(candidates, source, result.rejectionReasons);
  }

  result.candidatesFound = candidates.length;
  result.candidatesRejected = candidates.length - kept.length;

  logger.info(
    "candidates-found",
    `${source.name}: ${result.candidatesFound} links, ${kept.length} look like articles, ${result.candidatesRejected} rejected`,
  );

  // §9 step 5 — skip URLs Supabase already stores, in chunks of at most 15.
  const known = await articleUrlsExist(kept);
  const fresh = kept.filter((url) => !known.has(url));
  result.duplicatesSkipped = kept.length - fresh.length;

  if (result.duplicatesSkipped > 0) {
    logger.info(
      "duplicates-skipped",
      `${source.name}: ${result.duplicatesSkipped} already stored`,
    );
  }

  // Cap the work: enough attempts to absorb normal rejections, not unbounded.
  const queue = fresh.slice(0, limitPerSource * DETAIL_ATTEMPT_MULTIPLIER);

  let cursor = 0;

  while (cursor < queue.length && result.articlesInserted < limitPerSource) {
    // Narrow the batch to what is still needed. Checking the limit only between
    // fixed-size batches would overshoot — a run asking for 2 articles would
    // fetch and insert 3 whenever the first batch came back all-valid.
    const remaining = limitPerSource - result.articlesInserted;
    const batch = queue.slice(
      cursor,
      cursor + Math.min(DETAIL_CONCURRENCY, remaining),
    );
    cursor += batch.length;

    const outcomes = await Promise.all(
      batch.map((url) => scrapeDetailPage(url, source, logger)),
    );

    for (const [offset, outcome] of outcomes.entries()) {
      result.detailPagesScraped += 1;

      switch (outcome.kind) {
        case "inserted":
          result.articlesInserted += 1;
          logger.info("article-inserted", `${source.name}: ${batch[offset]}`);
          break;
        case "duplicate":
          result.duplicatesSkipped += 1;
          break;
        case "rejected":
          result.articlesRejected += 1;
          tally(result.rejectionReasons, outcome.reason);
          logger.info(
            "article-rejected",
            `${source.name}: ${batch[offset]} (${outcome.reason})`,
          );
          break;
        case "failed":
          result.articlesFailed += 1;
          tally(result.rejectionReasons, "fetch-failed");
          logger.warn(
            "article-failed",
            `${source.name}: ${batch[offset]} — ${outcome.message}`,
          );
          break;
      }
    }
  }

  logger.info(
    "source-complete",
    `${source.name}: ${result.articlesInserted} inserted, ${result.articlesRejected} rejected, ${result.articlesFailed} failed`,
  );

  return result;
}

/**
 * Runs a manual scrape across the selected sources (§16).
 *
 * Sources run sequentially: it keeps the terminal log readable and is gentler on
 * the Oxylabs account than fanning out across every source at once. A source
 * that throws is recorded and skipped — §16 wants the run to continue.
 */
export async function runManualScrape(
  options: ScrapeOptions,
): Promise<ScrapeSummary> {
  const logger = new RunLogger("scrape");
  const startedAt = Date.now();
  const { sources, limitPerSource } = options;

  logger.info(
    "scrape-started",
    `${sources.length} source(s), up to ${limitPerSource} article(s) each`,
    { sources: sources.map((source) => source.name), limitPerSource },
  );

  const results: SourceResult[] = [];

  for (const source of sources) {
    try {
      results.push(
        await scrapeSource(source, limitPerSource, oxylabsHomepageProvider, logger),
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "unknown error";
      logger.error("source-failed", `${source.name}: ${message}`);
      results.push({ ...emptyResult(source), error: message });
    }
  }

  const summary = summarise(results, Date.now() - startedAt);

  // §9: log the summary object at the end of the run, and keep a durable copy.
  console.info("[scrape] summary", summary);
  logger.info(
    "scrape.summary",
    `${summary.articlesInserted} article(s) inserted from ${summary.sourcesChecked} source(s) in ${summary.durationMs}ms`,
    { summary },
  );

  return summary;
}

function summarise(
  results: SourceResult[],
  durationMs: number,
): ScrapeSummary {
  const rejectionReasons: Partial<Record<RejectionReason, number>> = {};

  for (const result of results) {
    for (const [reason, count] of Object.entries(result.rejectionReasons)) {
      const key = reason as RejectionReason;
      rejectionReasons[key] = (rejectionReasons[key] ?? 0) + count;
    }
  }

  const total = (pick: (result: SourceResult) => number): number =>
    results.reduce((sum, result) => sum + pick(result), 0);

  return {
    // A run where every source failed is a failed run; a partial failure is not.
    status:
      results.length > 0 && results.every((result) => result.error !== null)
        ? "failed"
        : "completed",
    sourcesChecked: results.length,
    candidatesFound: total((result) => result.candidatesFound),
    candidatesRejected: total((result) => result.candidatesRejected),
    duplicatesSkipped: total((result) => result.duplicatesSkipped),
    detailPagesScraped: total((result) => result.detailPagesScraped),
    articlesInserted: total((result) => result.articlesInserted),
    articlesRejected: total((result) => result.articlesRejected),
    articlesFailed: total((result) => result.articlesFailed),
    durationMs,
    rejectionReasons,
    sources: results,
  };
}
