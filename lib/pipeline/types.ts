import type { Source } from "@/lib/supabase/types";

/**
 * Typed results for the scrape-to-insert pipeline (AGENTS.md §9).
 *
 * This module is types only — no I/O, no `server-only` marker needed. Keeping
 * the shapes here rather than in `lib/pipeline/scrape.ts` is what lets the
 * parsing layer report a rejection reason without importing the orchestrator.
 */

/**
 * Why a candidate URL or a scraped page did not become an article.
 *
 * A string union rather than free text so the summary's `rejectionReasons`
 * tally is exhaustive and type-checked — §9 requires rejection reasons grouped
 * by count, and a stray typo would silently split a bucket in two.
 */
export type RejectionReason =
  /** Failed the §12 candidate check — not shaped like an article detail URL. */
  | "url-not-article-shaped"
  /** Matched the §9 non-article reject list. */
  | "in-reject-list"
  /** Points at a different host than the source homepage (§9: homepage only). */
  | "cross-host"
  /** §13: image URL is required before saving. */
  | "missing-image"
  /** §13: published date is required before saving. */
  | "missing-date"
  /** Published date is implausibly far in the future — a parse artefact. */
  | "future-date"
  /** §13: title is generic, or a section/show/program/corporate page name. */
  | "generic-title"
  /** §13: canonical URL points at a listing/category/program/product page. */
  | "canonical-not-article"
  /** §13: body failed the content gate (paragraphs and characters both short). */
  | "thin-body"
  /** The detail page could not be fetched at all. */
  | "fetch-failed";

/** Rejection reasons that a JavaScript-rendered retry could plausibly fix. */
export const RENDER_FIXABLE_REASONS: readonly RejectionReason[] = [
  "missing-image",
  "missing-date",
  "thin-body",
];

/**
 * Where a source's homepage HTML comes from.
 *
 * This is the seam that keeps AGENTS.md §9 honest: manual scraping and §18
 * scheduler processing run the *same* extract → filter → dedupe → detail-scrape
 * → validate → clean → insert → log pipeline and "differ only in how they are
 * triggered and where the homepage HTML comes from". `scrapeSource` never calls
 * Oxylabs for a homepage — it calls this. The scheduler task supplies a provider
 * backed by completed Oxylabs job results and reuses everything else verbatim.
 *
 * `supportsRender` exists because that scheduler provider cannot re-render on
 * demand: its HTML is whatever the job already stored. The pipeline checks this
 * before spending a retry that could not change the answer.
 */
export interface HomepageHtmlProvider {
  /** Whether `getHomepageHtml` can honour `options.render`. */
  readonly supportsRender: boolean;
  getHomepageHtml(
    source: Source,
    options: { render: boolean },
  ): Promise<{ html: string; rendered: boolean }>;
}

/** One source's contribution to a run. Errors are recorded, not thrown (§16). */
export interface SourceResult {
  sourceId: string;
  sourceName: string;
  candidatesFound: number;
  candidatesRejected: number;
  duplicatesSkipped: number;
  detailPagesScraped: number;
  articlesInserted: number;
  articlesRejected: number;
  articlesFailed: number;
  rejectionReasons: Partial<Record<RejectionReason, number>>;
  /** Null unless the whole source failed; the run continues either way. */
  error: string | null;
}

/**
 * The §9 run summary — logged to the console, written to `logs`, and returned
 * as the `POST /api/scrape` response body (§16).
 */
export interface ScrapeSummary {
  status: "completed" | "failed";
  sourcesChecked: number;
  candidatesFound: number;
  candidatesRejected: number;
  duplicatesSkipped: number;
  detailPagesScraped: number;
  articlesInserted: number;
  articlesRejected: number;
  articlesFailed: number;
  durationMs: number;
  /** Only non-zero reasons appear, so an empty object means a clean run. */
  rejectionReasons: Partial<Record<RejectionReason, number>>;
  sources: SourceResult[];
}

/** Input to a manual run. `limitPerSource` counts *valid inserts*, not attempts. */
export interface ScrapeOptions {
  sources: Source[];
  limitPerSource: number;
}

/** One source's outcome from a schedule sync (AGENTS.md §18). */
export interface ScheduleSyncEntry {
  sourceId: string;
  sourceName: string;
  scheduleId: string | null;
  action: "created" | "deactivated" | "skipped" | "failed";
  /** Null unless `action` is `failed`; never contains a credential (§21). */
  error: string | null;
}

/** The result of `POST /api/oxylabs/schedules` (AGENTS.md §18). */
export interface ScheduleSyncSummary {
  status: "completed" | "failed";
  activeSources: number;
  created: number;
  /** Schedules switched off because their source is no longer active. */
  deactivated: number;
  /** Schedules live on Oxylabs with no row in `oxylabs_schedules` (§18). */
  orphansDeactivated: number;
  skipped: number;
  failed: number;
  durationMs: number;
  sources: ScheduleSyncEntry[];
}

/**
 * The result of processing scheduled results (AGENTS.md §18).
 *
 * Extends the §9 scrape summary rather than inventing a parallel shape — the two
 * modes run the identical pipeline, so they report identically. The extra fields
 * describe only what is unique to the scheduled path: which stored jobs were
 * consumed and how many are still waiting.
 */
export interface ScheduleProcessSummary extends ScrapeSummary {
  schedulesChecked: number;
  jobsProcessed: number;
  /**
   * Completed jobs left for the next pass because this one hit its per-schedule
   * cap. Non-zero here is the signal that a backlog is draining, not that work
   * was silently dropped.
   */
  jobsRemaining: number;
  jobsFaulted: number;
}

/** The result of one `GET /api/cron/pipeline` tick (AGENTS.md §18). */
export interface CronPipelineSummary {
  status: "completed" | "partial" | "failed";
  /** Null when step one threw; `error` then says why. */
  process: ScheduleProcessSummary | null;
  processError: string | null;
  /** Null when step two threw — which §18 says must be attempted regardless. */
  analysis: AnalysisSummary | null;
  analysisError: string | null;
  durationMs: number;
}

/**
 * Why an article could not be analyzed (AGENTS.md §19).
 *
 * A string union for the same reason as `RejectionReason`: the summary groups
 * failures by count, and free text would let a typo silently split one bucket
 * into two.
 */
export type AnalysisFailureReason =
  /** The model's response failed the Zod gate twice, or its percentages did not describe a whole. */
  | "invalid-output"
  /** The provider call itself failed — transport error, timeout, or an unparseable response. */
  | "model-error"
  /** The stored article had no usable body text to analyze. */
  | "missing-text"
  /** The analysis row could not be written. */
  | "insert-failed"
  /** The analysis was saved but `analyzed_at` could not be set. */
  | "update-failed"
  /**
   * The §20 embedding call failed. Not fatal to the article: the analysis is
   * still saved, `analyzed_at` stays null, and the backfill pass retries it.
   */
  | "embedding-failed"
  /** The embedding was generated but could not be written. */
  | "embedding-update-failed"
  /**
   * The topic-classification call failed during the backfill pass. Not fatal to
   * anything: the analysis is untouched and the article stays on the site, it is
   * just absent from the topic-filtered views until the next run retries it.
   */
  | "topics-failed"
  /** Topics were classified but could not be written. */
  | "topics-update-failed";

/**
 * One article's outcome.
 *
 * `skipped` means another run analyzed it first. `analyzed-without-embedding` is
 * the §20 half-success: the analysis is stored and correct, but the article stays
 * off the site until the backfill pass supplies its vector.
 */
export interface ArticleAnalysisResult {
  articleId: string;
  title: string;
  status: "analyzed" | "analyzed-without-embedding" | "skipped" | "failed";
  /** Null unless `status` is `failed` or `analyzed-without-embedding`. */
  reason: AnalysisFailureReason | null;
  /** Null on a clean success; never contains a credential (§21). */
  message: string | null;
}

/**
 * The §19 run summary — logged to the console, written to `logs` as a single
 * `analyze.summary` row, and returned as the `POST /api/analyze` response body.
 */
export interface AnalysisSummary {
  status: "completed" | "failed";
  /** Pending articles when the run started, before any were processed. */
  pending: number;
  analyzed: number;
  skipped: number;
  failed: number;
  batches: number;
  /**
   * Articles that came out of phase 1 with an embedding (AGENTS.md §20). Lower
   * than `analyzed` means some articles are waiting on the backfill pass.
   */
  embedded: number;
  /** Pre-existing analyses that gained an embedding in phase 2. */
  backfilled: number;
  /** Analyses still without a vector when the run ended. */
  embeddingsPending: number;
  /** Pre-existing analyses that gained topics in phase 3. */
  topicsBackfilled: number;
  /** Analyses still without topics when the run ended. */
  topicsPending: number;
  durationMs: number;
  /** Only non-zero reasons appear, so an empty object means a clean run. */
  failureReasons: Partial<Record<AnalysisFailureReason, number>>;
  articles: ArticleAnalysisResult[];
}

/**
 * Input to an analysis run. Every field is optional, and the default — analyze
 * every pending article — is what §19 requires: no cap at 10, no hardcoding to
 * the latest scrape, specific ids, or specific sources.
 */
export interface AnalyzeOptions {
  /** Stop after this many articles. Unset means "until none are pending". */
  limit?: number;
  /** Analyze only these articles, and only if they are pending. */
  articleIds?: string[];
  /** Overrides `ANALYSIS_BATCH_SIZE` for this run. */
  batchSize?: number;
}
