/**
 * View model for the news surfaces. The shape mirrors the Supabase read
 * `articles ⨝ article_analyses ⨝ sources` (AGENTS.md §7) so the mock source in
 * `mock-articles.ts` can later be swapped for `lib/supabase/queries/articles.ts`
 * without touching any component.
 */

export type SentimentLabel = "positive" | "neutral" | "negative";

export type BiasLabel = "left" | "center" | "right" | "mixed" | "unclear";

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
