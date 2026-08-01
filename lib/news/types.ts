/**
 * View model for the news surfaces. The shape mirrors the Supabase read
 * `articles ⨝ article_analyses ⨝ sources` (AGENTS.md §7), which is what let
 * `lib/supabase/queries/articles.ts` replace the original fixtures without a
 * single component changing.
 *
 * Components import these types; they never see a database row. The mapping
 * from row to view model lives in `lib/supabase/mappers.ts`.
 */

// Re-exported so every component keeps importing labels from `@/lib/news/types`
// while the database stays their single source of truth (AGENTS.md §7).
export type { BiasLabel, SentimentLabel } from "@/lib/supabase/types";

import type { BiasLabel, SentimentLabel } from "@/lib/supabase/types";

/** Subset of `article_analyses` the cards need (AGENTS.md §19). */
export interface ArticleAnalysisSummary {
  sentimentScore: number;
  sentimentLabel: SentimentLabel;
  biasLabel: BiasLabel;
  /** Whole percentages; the three values total 100. */
  leftPercentage: number;
  centerPercentage: number;
  rightPercentage: number;
  /** 0 to 1. */
  confidence: number;
}

export interface ArticleSourceSummary {
  id: string;
  name: string;
}

export interface HomeArticle {
  id: string;
  title: string;
  /** Original article URL; the card links to the SKEW details page, not this. */
  url: string;
  imageUrl: string | null;
  /** ISO-8601 UTC, as stored in `articles.published_at`. */
  publishedAt: string;
  source: ArticleSourceSummary;
  analysis: ArticleAnalysisSummary;
}

/** Everything `article_analyses` holds for the details page (AGENTS.md §19). */
export interface ArticleAnalysisDetail extends ArticleAnalysisSummary {
  /**
   * Neutral summary. Stored as one text field; blank-line-separated blocks are
   * rendered as bullets, a single block as a paragraph.
   */
  summary: string;
  framingNotes: string;
  loadedTerms: string[];
  disclaimer: string;
  /** Model that produced the analysis, e.g. `gpt-4o-mini`. */
  model: string;
}

export interface ArticleDetail extends HomeArticle {
  /** Cleaned article body from `articles.raw_text`; paragraphs split by blank lines. */
  rawText: string;
  /** ISO-8601 UTC, as stored in `articles.analyzed_at`. */
  analyzedAt: string;
  analysis: ArticleAnalysisDetail;
}
