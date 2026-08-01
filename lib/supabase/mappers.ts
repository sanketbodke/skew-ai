import type {
  ArticleAnalysisDetail,
  ArticleAnalysisSummary,
  ArticleDetail,
  HomeArticle,
} from "@/lib/news/types";
import type { BiasLabel, SentimentLabel } from "@/lib/supabase/types";

/**
 * Row shapes returned by the joined selects in `queries/articles.ts`, and the
 * pure functions that turn them into the view models the pages render.
 *
 * The mapping is only renaming plus timestamp normalisation. Formatting —
 * dates, read time, splitting text into paragraphs — belongs to the components,
 * which call `lib/format.ts` themselves; doing any of it here would produce two
 * sources of truth for the same string.
 */

/** A to-one embed arrives as an object, or as an array on some select shapes. */
type Embedded<T> = T | T[] | null;

interface SourceEmbed {
  id: string;
  name: string;
}

interface AnalysisSummaryEmbed {
  sentiment_score: number;
  sentiment_label: SentimentLabel;
  bias_label: BiasLabel;
  left_percentage: number;
  center_percentage: number;
  right_percentage: number;
  confidence: number;
}

interface AnalysisDetailEmbed extends AnalysisSummaryEmbed {
  summary: string;
  framing_notes: string;
  loaded_terms: string[];
  disclaimer: string;
  model: string;
}

export interface HomeArticleRow {
  id: string;
  title: string;
  url: string;
  image_url: string;
  published_at: string;
  sources: Embedded<SourceEmbed>;
  article_analyses: Embedded<AnalysisSummaryEmbed>;
}

export interface ArticleDetailRow {
  id: string;
  title: string;
  url: string;
  image_url: string;
  published_at: string;
  raw_text: string;
  analyzed_at: string | null;
  sources: Embedded<SourceEmbed>;
  article_analyses: Embedded<AnalysisDetailEmbed>;
}

/**
 * PostgREST returns `timestamptz` with a `+00:00` offset; the view models
 * document ISO-8601 UTC, which is what `lib/format.ts` and the components read.
 */
function toIsoUtc(value: string): string {
  return new Date(value).toISOString();
}

/**
 * Unwraps a to-one embed. The queries use `!inner`, so a missing embed means the
 * select shape changed rather than the row being legitimately unjoined — hence a
 * throw rather than a null return, so it surfaces instead of rendering blank.
 */
function requireEmbedded<T>(value: Embedded<T>, field: string, articleId: string): T {
  const row = Array.isArray(value) ? value[0] : value;

  if (!row) {
    throw new Error(`Article ${articleId} came back without its ${field} join.`);
  }

  return row;
}

function toAnalysisSummary(analysis: AnalysisSummaryEmbed): ArticleAnalysisSummary {
  return {
    sentimentScore: analysis.sentiment_score,
    sentimentLabel: analysis.sentiment_label,
    biasLabel: analysis.bias_label,
    leftPercentage: analysis.left_percentage,
    centerPercentage: analysis.center_percentage,
    rightPercentage: analysis.right_percentage,
    confidence: analysis.confidence,
  };
}

function toAnalysisDetail(analysis: AnalysisDetailEmbed): ArticleAnalysisDetail {
  return {
    ...toAnalysisSummary(analysis),
    summary: analysis.summary,
    framingNotes: analysis.framing_notes,
    loadedTerms: analysis.loaded_terms,
    disclaimer: analysis.disclaimer,
    model: analysis.model,
  };
}

export function toHomeArticle(row: HomeArticleRow): HomeArticle {
  const source = requireEmbedded(row.sources, "source", row.id);
  const analysis = requireEmbedded(row.article_analyses, "analysis", row.id);

  return {
    id: row.id,
    title: row.title,
    url: row.url,
    imageUrl: row.image_url,
    publishedAt: toIsoUtc(row.published_at),
    source: { id: source.id, name: source.name },
    analysis: toAnalysisSummary(analysis),
  };
}

export function toArticleDetail(row: ArticleDetailRow): ArticleDetail {
  const source = requireEmbedded(row.sources, "source", row.id);
  const analysis = requireEmbedded(row.article_analyses, "analysis", row.id);

  // The query filters these out, so a null here means the filter was dropped.
  if (!row.analyzed_at) {
    throw new Error(`Article ${row.id} has an analysis but no analyzed_at.`);
  }

  return {
    id: row.id,
    title: row.title,
    url: row.url,
    imageUrl: row.image_url,
    publishedAt: toIsoUtc(row.published_at),
    analyzedAt: toIsoUtc(row.analyzed_at),
    rawText: row.raw_text,
    source: { id: source.id, name: source.name },
    analysis: toAnalysisDetail(analysis),
  };
}
