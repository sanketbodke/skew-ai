import {
  toArticleDetail,
  toHomeArticle,
  type ArticleDetailRow,
  type HomeArticleRow,
} from "@/lib/supabase/mappers";
import { createServiceClient } from "@/lib/supabase/server";
import type { ArticleInsert } from "@/lib/supabase/types";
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
 */
export const MAX_URLS_PER_IN_QUERY = 15;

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
