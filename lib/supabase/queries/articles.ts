import {
  toArticleDetail,
  toHomeArticle,
  type ArticleDetailRow,
  type HomeArticleRow,
} from "@/lib/supabase/mappers";
import { createServiceClient } from "@/lib/supabase/server";
import type {
  ArticleAnalysisInsert,
  ArticleInsert,
} from "@/lib/supabase/types";
import type { ArticleDetail, HomeArticle } from "@/lib/news/types";

/**
 * Article reads for the news surfaces — the data access layer the pages call.
 * Nothing outside this module builds an article query, and no component sees a
 * database row (AGENTS.md §5).
 *
 * Every function here goes through the service-role client, so this module is
 * server-only by construction.
 */

/** Cards shown on the home grid when no explicit limit is passed. */
export const HOME_ARTICLE_LIMIT = 12;

/** AGENTS.md §20 fixes the related-articles cap at 5. */
export const RELATED_ARTICLE_LIMIT = 5;

/**
 * `!inner` on `article_analyses` is what keeps unanalyzed articles off the site:
 * a row only appears once its analysis exists. That is stricter than testing
 * `analyzed_at` alone, which AGENTS.md §19 warns can be set while the analysis
 * row is absent.
 *
 * Note the join is expressed as an embed, never as `.eq('article_analyses.x', …)`
 * — supabase-js generates broken SQL for foreign-column filters (§21).
 */
const HOME_SELECT = `
  id,
  title,
  url,
  image_url,
  published_at,
  sources!inner ( id, name ),
  article_analyses!inner (
    sentiment_score,
    sentiment_label,
    bias_label,
    left_percentage,
    center_percentage,
    right_percentage,
    confidence
  )
` as const;

const DETAIL_SELECT = `
  id,
  title,
  url,
  image_url,
  published_at,
  raw_text,
  analyzed_at,
  sources!inner ( id, name ),
  article_analyses!inner (
    summary,
    sentiment_score,
    sentiment_label,
    bias_label,
    left_percentage,
    center_percentage,
    right_percentage,
    confidence,
    framing_notes,
    loaded_terms,
    disclaimer,
    model
  )
` as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads the analyzed articles the home page renders, newest first.
 */
export async function getHomeArticles(
  limit: number = HOME_ARTICLE_LIMIT,
): Promise<HomeArticle[]> {
  const { data, error } = await createServiceClient()
    .from("articles")
    .select(HOME_SELECT)
    .not("analyzed_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(limit)
    // Hand-written types carry no relationship metadata, so the embed shape is
    // declared rather than inferred.
    .overrideTypes<HomeArticleRow[], { merge: false }>();

  if (error) {
    throw new Error(`getHomeArticles failed: ${error.message}`);
  }

  return (data ?? []).map(toHomeArticle);
}

/**
 * Reads one analyzed article with its full analysis for the details page.
 *
 * Returns `null` for an unknown id, an unanalyzed article, or an id that is not
 * a UUID. The last case matters: passing a non-UUID straight to Postgres raises
 * `22P02 invalid input syntax for type uuid`, which would render a 500 where the
 * page wants a 404.
 */
export async function getArticleDetailById(
  id: string,
): Promise<ArticleDetail | null> {
  if (!UUID_PATTERN.test(id)) {
    return null;
  }

  const { data, error } = await createServiceClient()
    .from("articles")
    .select(DETAIL_SELECT)
    .eq("id", id)
    .not("analyzed_at", "is", null)
    // maybeSingle, not single: a miss should be `data: null`, not an error.
    .maybeSingle()
    .overrideTypes<ArticleDetailRow, { merge: false }>();

  if (error) {
    throw new Error(`getArticleDetailById failed for ${id}: ${error.message}`);
  }

  return data ? toArticleDetail(data) : null;
}

/**
 * Reads the articles most similar to the one being read.
 *
 * Stubbed until pgvector lands (AGENTS.md §20). Similarity is cosine distance
 * (`<=>`) between `article_analyses.embedding` values, and that column does not
 * exist yet — so this returns nothing rather than substituting "recent articles"
 * and calling them related. `RelatedStories` renders `null` for an empty array,
 * which is exactly the "no embedding, no section" behaviour §20 specifies.
 *
 * §20 changes this in place: the signature gains the current article's embedding
 * and the body becomes the ordered cosine-distance query, capped at
 * `RELATED_ARTICLE_LIMIT`.
 */
export async function getRelatedArticles(
  articleId: string,
): Promise<HomeArticle[]> {
  void articleId;
  return [];
}

/**
 * AGENTS.md §9's **URL existence check**: "query in small chunks and never pass
 * more than 15 URLs to a single `.in()` filter."
 *
 * `getPendingArticles` reuses this ceiling for its id chunks rather than
 * inventing a second one — same constraint, same number.
 */
export const MAX_URLS_PER_IN_QUERY = 15;

/**
 * The §19 pending-analysis select.
 *
 * `article_analyses ( id )` is a plain embed, **not** `!inner`: the whole point
 * is to find articles where that side is absent. `sources!inner` is inner
 * because an article without a source is a broken row, not a pending one.
 */
const PENDING_SELECT = `
  id,
  title,
  url,
  published_at,
  raw_text,
  analyzed_at,
  sources!inner ( id, name ),
  article_analyses ( id )
` as const;

interface PendingArticleRow {
  id: string;
  title: string;
  url: string;
  published_at: string;
  raw_text: string;
  analyzed_at: string | null;
  sources: { id: string; name: string } | { id: string; name: string }[] | null;
  /** Null when no analysis exists — `article_id` is unique, so never a list. */
  article_analyses: { id: string } | { id: string }[] | null;
}

/** An article awaiting analysis, in the shape the pipeline prompts with. */
export interface PendingArticle {
  id: string;
  title: string;
  url: string;
  publishedAt: string;
  rawText: string;
  sourceName: string;
}

/** True when the embed came back empty — i.e. the article has no analysis row. */
function hasNoAnalysis(row: PendingArticleRow): boolean {
  const analysis = row.article_analyses;

  if (analysis === null || analysis === undefined) {
    return true;
  }

  return Array.isArray(analysis) && analysis.length === 0;
}

function toPendingArticle(row: PendingArticleRow): PendingArticle {
  const source = Array.isArray(row.sources) ? row.sources[0] : row.sources;

  return {
    id: row.id,
    title: row.title,
    url: row.url,
    publishedAt: new Date(row.published_at).toISOString(),
    rawText: row.raw_text,
    // `sources!inner` guarantees the join, but the name is only used for prompt
    // attribution, so a surprise here degrades rather than throwing mid-run.
    sourceName: source?.name ?? "Unknown source",
  };
}

/**
 * AGENTS.md §19's **pending-analysis check**.
 *
 * An article is pending when **no `article_analyses` row exists for it** — never
 * `analyzed_at IS NULL` alone, which §19 warns can be set while the analysis row
 * is absent (e.g. after a manual delete). Such an article is genuinely
 * unanalyzed and must be picked up again; testing `analyzed_at` would skip it
 * forever.
 *
 * Two layers do that job:
 *
 *   1. `.is("article_analyses", null)` — PostgREST's filter on an *embedded
 *      resource*, which is not the §21 gotcha (that is about
 *      `.eq('foreignTable.column', …)`, a filter on a joined *column*, which
 *      generates broken SQL). Verified against this project's database:
 *      `article_analyses=not.is.null` returns no rows while
 *      `article_analyses=is.null` returns rows, so it genuinely filters.
 *   2. `hasNoAnalysis` in JavaScript — the actual gate. Layer 1 only keeps a
 *      backfill from paging the whole table. If PostgREST ever stopped honouring
 *      it, the cost would be extra reads, never a re-analyzed article.
 */
export async function getPendingArticles(
  options: { limit?: number; articleIds?: string[] } = {},
): Promise<PendingArticle[]> {
  const { limit, articleIds } = options;
  const client = createServiceClient();

  const runQuery = async (ids?: string[]): Promise<PendingArticleRow[]> => {
    let query = client
      .from("articles")
      .select(PENDING_SELECT)
      // Filters the embedded resource, not one of its columns — see above.
      .is("article_analyses", null)
      .order("published_at", { ascending: false });

    if (ids) {
      query = query.in("id", ids);
    }

    if (limit !== undefined) {
      query = query.limit(limit);
    }

    const { data, error } = await query.overrideTypes<
      PendingArticleRow[],
      { merge: false }
    >();

    if (error) {
      throw new Error(`getPendingArticles failed: ${error.message}`);
    }

    return data ?? [];
  };

  let rows: PendingArticleRow[];

  if (articleIds === undefined) {
    rows = await runQuery();
  } else if (articleIds.length === 0) {
    rows = [];
  } else {
    rows = [];

    // Chunked for the same reason `articleUrlsExist` chunks: a long `.in()` list
    // is a long URL, and PostgREST has limits we should not discover in prod.
    for (
      let index = 0;
      index < articleIds.length;
      index += MAX_URLS_PER_IN_QUERY
    ) {
      rows.push(
        ...(await runQuery(
          articleIds.slice(index, index + MAX_URLS_PER_IN_QUERY),
        )),
      );
    }
  }

  const pending = rows.filter(hasNoAnalysis).map(toPendingArticle);

  // `limit` is applied per query, so a chunked id run can overshoot it.
  return limit === undefined ? pending : pending.slice(0, limit);
}

/** Counts articles awaiting analysis, using the same rule as `getPendingArticles`. */
export async function countPendingArticles(): Promise<number> {
  const { count, error } = await createServiceClient()
    .from("articles")
    .select("id, article_analyses ( id )", { count: "exact", head: true })
    .is("article_analyses", null);

  if (error) {
    throw new Error(`countPendingArticles failed: ${error.message}`);
  }

  return count ?? 0;
}

/**
 * Returns which of `urls` Supabase already stores, matching on either dedupe
 * key (§10: "Use original URL and canonical URL for dedupe").
 *
 * Two queries per chunk rather than one `.or()`: article URLs routinely contain
 * commas and parentheses, which are PostgREST's own filter delimiters inside an
 * `.or()` string. `.in()` escapes its values properly, so splitting the work
 * avoids a whole class of silent mismatches.
 *
 * Both filters are on `articles`' own columns, so the §21 joined-table filter
 * gotcha does not apply here.
 */
export async function articleUrlsExist(urls: string[]): Promise<Set<string>> {
  const existing = new Set<string>();

  if (urls.length === 0) {
    return existing;
  }

  const client = createServiceClient();
  const unique = [...new Set(urls)];

  for (let index = 0; index < unique.length; index += MAX_URLS_PER_IN_QUERY) {
    const chunk = unique.slice(index, index + MAX_URLS_PER_IN_QUERY);

    for (const column of ["url", "canonical_url"] as const) {
      const { data, error } = await client
        .from("articles")
        .select("url, canonical_url")
        .in(column, chunk);

      if (error) {
        throw new Error(
          `articleUrlsExist failed on ${column}: ${error.message}`,
        );
      }

      for (const row of data ?? []) {
        existing.add(row.url);

        if (row.canonical_url) {
          existing.add(row.canonical_url);
        }
      }
    }
  }

  return existing;
}

/** Postgres unique violation — another run inserted this article first. */
const UNIQUE_VIOLATION = "23505";

export type InsertArticleResult =
  | { inserted: true; id: string }
  | { inserted: false; duplicate: boolean };

/**
 * Appends one scraped article.
 *
 * Insert only — §10 makes articles append-only, so there is deliberately no
 * update, upsert, or delete path in this module. The `url` / `canonical_url`
 * unique constraints are the last line of dedupe defence behind
 * `articleUrlsExist`, and losing that race is an ordinary outcome, not a
 * failure: it comes back as `duplicate: true` for the caller to count.
 */
export async function insertArticle(
  row: ArticleInsert,
): Promise<InsertArticleResult> {
  const { data, error } = await createServiceClient()
    .from("articles")
    .insert(row)
    .select("id")
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      return { inserted: false, duplicate: true };
    }

    throw new Error(`insertArticle failed for ${row.url}: ${error.message}`);
  }

  return { inserted: true, id: data.id };
}

export type SaveAnalysisResult =
  | { status: "saved" }
  /** Another run wrote the analysis first. `analyzed_at` is still reconciled. */
  | { status: "duplicate" }
  | { status: "insert-failed"; message: string }
  | { status: "update-failed"; message: string };

/**
 * Writes one analysis and marks its article analyzed (AGENTS.md §19).
 *
 * The order is the contract: **insert first, then set `analyzed_at`**. There is
 * no transaction across two supabase-js calls, so one of them can land alone,
 * and only this ordering fails safe.
 *
 *   * Insert succeeds, update fails → the article has its analysis but stays off
 *     the site (`getHomeArticles` filters on `analyzed_at`), and is not
 *     re-analyzed, because pending detection is join-based. The next run repairs
 *     it for free.
 *   * The reverse order → an article marked analyzed with no analysis to show,
 *     which is exactly the broken state §19 warns about.
 *
 * Append-only, like `insertArticle`: no update or delete path for an analysis
 * that already exists. Expected database rejections come back as typed outcomes
 * rather than exceptions, so the run can count one bad article and continue.
 */
export async function saveAnalysis(
  articleId: string,
  row: ArticleAnalysisInsert,
): Promise<SaveAnalysisResult> {
  const client = createServiceClient();
  const { error: insertError } = await client
    .from("article_analyses")
    .insert(row);

  // `article_id` is unique, so a 23505 means a concurrent run got there first.
  // That is a benign race with a correct result already in the table, not a
  // failure — fall through and make sure `analyzed_at` matches reality.
  const duplicate = insertError?.code === UNIQUE_VIOLATION;

  if (insertError && !duplicate) {
    return { status: "insert-failed", message: insertError.message };
  }

  const { error: updateError } = await client
    .from("articles")
    .update({ analyzed_at: new Date().toISOString() })
    .eq("id", articleId);

  if (updateError) {
    return { status: "update-failed", message: updateError.message };
  }

  return { status: duplicate ? "duplicate" : "saved" };
}
