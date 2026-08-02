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
