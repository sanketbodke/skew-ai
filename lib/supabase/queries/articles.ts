import {
  toArticleDetail,
  toHomeArticleFromRpc,
  toRelatedArticle,
  type ArticleDetailRow,
  type HomeArticleRpcRow,
} from "@/lib/supabase/mappers";
import { createServiceClient } from "@/lib/supabase/server";
import type {
  ArticleAnalysisInsert,
  ArticleInsert,
} from "@/lib/supabase/types";
import type { ArticleDetail, HomeArticle } from "@/lib/news/types";
import type { TopicSlug } from "@/lib/news/topics";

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

export interface HomeArticleOptions {
  /** A slug from `lib/news/topics.ts`. Omitted or null means the full feed. */
  topic?: TopicSlug | null;
  limit?: number;
}

/**
 * Reads the analyzed articles the home page renders, newest first, optionally
 * filtered to one topic.
 *
 * Goes through the `list_home_articles` RPC rather than a PostgREST select.
 * The topic filter is on `article_analyses.topics` while the ordering and the
 * `analyzed_at` gate are on `articles`, so whichever table the query starts from,
 * one of the three conditions lands on a joined table — and AGENTS.md §21 rules
 * that out, because supabase-js generates broken SQL for foreign-column filters.
 * Expressing all three in SQL is the only way to get them right at once.
 *
 * The unfiltered feed uses the same function with a null topic, so there is one
 * code path to keep correct instead of two that can drift.
 */
export async function getHomeArticles(
  options: HomeArticleOptions = {},
): Promise<HomeArticle[]> {
  const { topic = null, limit = HOME_ARTICLE_LIMIT } = options;

  const { data, error } = await createServiceClient()
    .rpc("list_home_articles", { p_topic: topic, p_limit: limit })
    // Hand-written types, so the row shape is declared rather than inferred.
    .overrideTypes<HomeArticleRpcRow[], { merge: false }>();

  if (error) {
    throw new Error(`getHomeArticles failed: ${error.message}`);
  }

  return (data ?? []).map(toHomeArticleFromRpc);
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
 * Reads one article's embedding (AGENTS.md §20).
 *
 * Kept separate from `getArticleDetailById` on purpose. `ArticleDetail` is passed
 * to components, so carrying the vector on it would serialise 1536 floats —
 * roughly 30 KB — into the RSC payload of every details page for data no
 * component renders. The details page runs this alongside the detail read in a
 * `Promise.all`, so the separation costs no extra round trip.
 *
 * A null result is the §20 "no embedding, no section" signal: the caller skips
 * the related query entirely rather than running it with a meaningless vector.
 *
 * **Returns `null` on failure instead of throwing**, like `getRelatedArticles`
 * and unlike the rest of this module. Both functions serve one secondary section
 * of the page, and neither should be able to turn a working article into an error
 * page — which is exactly what happened before the pgvector migration was applied
 * and this threw `column article_analyses.embedding does not exist`. A database
 * that predates the migration degrades to "no Related Stories", which is the
 * honest rendering of a site with no embeddings.
 *
 * The UUID guard is here for the same reason `getArticleDetailById` has one:
 * passing a non-UUID straight to Postgres raises `22P02 invalid input syntax for
 * type uuid`, which would render a 500 where the page wants a 404.
 */
export async function getArticleEmbedding(
  articleId: string,
): Promise<number[] | null> {
  if (!UUID_PATTERN.test(articleId)) {
    return null;
  }

  const { data, error } = await createServiceClient()
    .from("article_analyses")
    .select("embedding")
    .eq("article_id", articleId)
    .maybeSingle();

  if (error) {
    console.warn(
      `[queries] embedding-read-failed — article ${articleId}: ${error.message}`,
    );
    return null;
  }

  return parseEmbedding(data?.embedding ?? null, articleId);
}

/**
 * Turns a stored vector into numbers.
 *
 * PostgREST hands back a `vector` column in its text form — `"[0.1,0.2,…]"` —
 * not as a JSON array, though a future client version returning a real array
 * would also be correct. Both are accepted.
 *
 * Anything unusable degrades to `null` with a warning rather than throwing: a
 * malformed vector should cost a reader the Related Stories section, not the
 * article they came to read.
 */
function parseEmbedding(value: unknown, articleId: string): number[] | null {
  if (value === null || value === undefined) {
    return null;
  }

  let parsed: unknown = value;

  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      console.warn(
        `[queries] embedding-unparseable — article ${articleId}: stored vector is not valid JSON`,
      );
      return null;
    }
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length === 0 ||
    !parsed.every((entry) => typeof entry === "number" && Number.isFinite(entry))
  ) {
    console.warn(
      `[queries] embedding-unusable — article ${articleId}: stored vector is not an array of finite numbers`,
    );
    return null;
  }

  return parsed as number[];
}

/**
 * Reads the articles most similar to the one being read (AGENTS.md §20).
 *
 * Similarity is cosine distance (`<=>`) between `article_analyses.embedding`
 * values, ordered ascending and capped at `RELATED_ARTICLE_LIMIT`. That ordering
 * has no supabase-js equivalent — PostgREST cannot express a distance operator —
 * so the query lives in the `match_related_articles` function in
 * `supabase/schema.sql` and is called here by RPC.
 *
 * **This one returns `[]` on failure instead of throwing**, unlike every other
 * read in this module. Related Stories is a secondary section on a page that
 * renders perfectly well without it; a missing function or a bad vector should
 * not turn a working article into an error page. The failure is logged, not
 * swallowed silently.
 */
export async function getRelatedArticles(
  articleId: string,
  embedding: number[],
): Promise<HomeArticle[]> {
  if (!UUID_PATTERN.test(articleId) || embedding.length === 0) {
    return [];
  }

  const { data, error } = await createServiceClient().rpc(
    "match_related_articles",
    {
      p_article_id: articleId,
      p_embedding: embedding,
      p_limit: RELATED_ARTICLE_LIMIT,
    },
  );

  if (error) {
    console.warn(
      `[queries] related-articles-failed — article ${articleId}: ${error.message}`,
    );
    return [];
  }

  return (data ?? []).map(toRelatedArticle);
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
  /**
   * The analysis is stored but its embedding is not, so `analyzed_at` was left
   * null (AGENTS.md §20). The article stays off the site until the pipeline's
   * backfill pass fills the vector in — see `saveEmbedding`.
   */
  | { status: "saved-without-embedding" }
  /** Another run wrote the analysis first. `analyzed_at` is still reconciled. */
  | { status: "duplicate" }
  | { status: "insert-failed"; message: string }
  | { status: "update-failed"; message: string };

/**
 * Writes one analysis, its embedding, and marks the article analyzed
 * (AGENTS.md §19 and §20).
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
 * §20 extends that rule to the embedding: "Update `analyzed_at` only after both
 * analysis and embedding are saved." A null `embedding` therefore writes the
 * analysis and stops. The article is then invisible *and* not pending — it has
 * an analysis row — so it would be stranded if nothing else looked for it. What
 * looks for it is `getAnalysesMissingEmbedding`, and `saveEmbedding` is what sets
 * `analyzed_at` once the vector lands. The two halves must stay in step.
 *
 * Append-only, like `insertArticle`: no update or delete path for an analysis
 * that already exists. Expected database rejections come back as typed outcomes
 * rather than exceptions, so the run can count one bad article and continue.
 */
export async function saveAnalysis(
  articleId: string,
  row: ArticleAnalysisInsert,
  embedding: number[] | null,
): Promise<SaveAnalysisResult> {
  const client = createServiceClient();
  const { error: insertError } = await client
    .from("article_analyses")
    .insert({ ...row, embedding });

  // `article_id` is unique, so a 23505 means a concurrent run got there first.
  // That is a benign race with a correct result already in the table, not a
  // failure — fall through and make sure `analyzed_at` matches reality.
  const duplicate = insertError?.code === UNIQUE_VIOLATION;

  if (insertError && !duplicate) {
    return { status: "insert-failed", message: insertError.message };
  }

  if (!embedding) {
    return { status: "saved-without-embedding" };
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

/** An analysis still waiting for its vector, with the text needed to build one. */
export interface AnalysisMissingEmbedding {
  articleId: string;
  title: string;
  rawText: string;
}

/**
 * Finds analyses that have no embedding yet (AGENTS.md §20).
 *
 * This exists because §20's claim that such rows "will automatically be picked up
 * for embedding backfill" by the §19 pending-analysis check is not true: that
 * check finds articles with **no** `article_analyses` row, so a row that exists
 * with a null embedding is excluded by construction. Without this query, every
 * article analyzed before pgvector landed would stay unembedded forever and
 * Related Stories would never appear.
 *
 * Two kinds of row show up here, and both want the same repair:
 *   * analyses written before §20 existed;
 *   * analyses whose embedding call failed moments ago (see `saveAnalysis`).
 *
 * The filter is on `article_analyses`' own column, never
 * `.eq('articles.embedding', …)` — supabase-js generates broken SQL for
 * foreign-column filters (§21).
 */
export async function getAnalysesMissingEmbedding(
  options: { limit?: number } = {},
): Promise<AnalysisMissingEmbedding[]> {
  let query = createServiceClient()
    .from("article_analyses")
    .select("article_id, articles!inner ( title, raw_text )")
    .is("embedding", null);

  if (options.limit !== undefined) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query.overrideTypes<
    {
      article_id: string;
      articles:
        | { title: string; raw_text: string }
        | { title: string; raw_text: string }[]
        | null;
    }[],
    { merge: false }
  >();

  if (error) {
    throw new Error(`getAnalysesMissingEmbedding failed: ${error.message}`);
  }

  const rows: AnalysisMissingEmbedding[] = [];

  for (const row of data ?? []) {
    const article = Array.isArray(row.articles) ? row.articles[0] : row.articles;

    // `!inner` guarantees the join; a miss means the select shape changed. Skip
    // rather than throw — one odd row should not stop a backfill.
    if (!article) {
      continue;
    }

    rows.push({
      articleId: row.article_id,
      title: article.title,
      rawText: article.raw_text,
    });
  }

  return rows;
}

/**
 * Counts analyses still waiting for a vector, using the same rule as
 * `getAnalysesMissingEmbedding`.
 *
 * A `head: true` count, not `getAnalysesMissingEmbedding(...).length`: that
 * function selects `raw_text`, so counting through it would drag every
 * unembedded article's full body over the wire to produce one integer.
 */
export async function countAnalysesMissingEmbedding(): Promise<number> {
  const { count, error } = await createServiceClient()
    .from("article_analyses")
    .select("id", { count: "exact", head: true })
    .is("embedding", null);

  if (error) {
    throw new Error(`countAnalysesMissingEmbedding failed: ${error.message}`);
  }

  return count ?? 0;
}

export type SaveEmbeddingResult =
  | { status: "saved" }
  | { status: "update-failed"; message: string }
  | { status: "analyzed-at-failed"; message: string };

/**
 * Backfills one analysis's embedding and marks the article analyzed (§20).
 *
 * The `analyzed_at` write is not redundant with `saveAnalysis`: an article whose
 * embedding failed the first time never got one, and this is the only path that
 * releases it onto the site.
 *
 * It is scoped with `.is("analyzed_at", null)` so backfilling a vector onto an
 * article analyzed weeks ago does not restamp it as analyzed today — the details
 * page shows that timestamp to readers. Only genuinely unreleased articles are
 * touched; for everyone else the update matches no rows, which is the intent.
 *
 * Same ordering rule as `saveAnalysis`: the vector lands before the flag, so a
 * half-completed repair leaves the article hidden rather than visible and broken.
 */
export async function saveEmbedding(
  articleId: string,
  embedding: number[],
): Promise<SaveEmbeddingResult> {
  const client = createServiceClient();

  const { error: updateError } = await client
    .from("article_analyses")
    .update({ embedding })
    .eq("article_id", articleId);

  if (updateError) {
    return { status: "update-failed", message: updateError.message };
  }

  const { error: analyzedAtError } = await client
    .from("articles")
    .update({ analyzed_at: new Date().toISOString() })
    .eq("id", articleId)
    .is("analyzed_at", null);

  if (analyzedAtError) {
    return { status: "analyzed-at-failed", message: analyzedAtError.message };
  }

  return { status: "saved" };
}

/** An analysis with no topics yet, and the text needed to classify it. */
export interface AnalysisMissingTopics {
  articleId: string;
  title: string;
  rawText: string;
}

/**
 * Finds analyses that have no topics yet.
 *
 * The same structural trap as `getAnalysesMissingEmbedding`, one column over:
 * §19's pending check matches articles with **no** `article_analyses` row, so a
 * row that exists with an empty `topics` array is excluded by construction.
 * Without this query, every article analyzed before the topic vocabulary landed
 * would stay untagged forever and the topic rail would filter to nothing.
 *
 * `.containedBy("topics", [])` rather than a test for null or a length check.
 * The column is `not null default '{}'`, so there is no null to find, and
 * PostgREST cannot express `array_length(...) = 0`. Containment does it exactly:
 * `topics <@ '{}'` is true only for the empty array.
 *
 * The filter is on `article_analyses`' own column, never a foreign one (§21).
 */
export async function getAnalysesMissingTopics(
  options: { limit?: number } = {},
): Promise<AnalysisMissingTopics[]> {
  let query = createServiceClient()
    .from("article_analyses")
    .select("article_id, articles!inner ( title, raw_text )")
    .containedBy("topics", []);

  if (options.limit !== undefined) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query.overrideTypes<
    {
      article_id: string;
      articles:
        | { title: string; raw_text: string }
        | { title: string; raw_text: string }[]
        | null;
    }[],
    { merge: false }
  >();

  if (error) {
    throw new Error(`getAnalysesMissingTopics failed: ${error.message}`);
  }

  const rows: AnalysisMissingTopics[] = [];

  for (const row of data ?? []) {
    const article = Array.isArray(row.articles) ? row.articles[0] : row.articles;

    // `!inner` guarantees the join; a miss means the select shape changed. Skip
    // rather than throw — one odd row should not stop a backfill.
    if (!article) {
      continue;
    }

    rows.push({
      articleId: row.article_id,
      title: article.title,
      rawText: article.raw_text,
    });
  }

  return rows;
}

/**
 * Counts analyses still waiting for topics, using the same rule as
 * `getAnalysesMissingTopics`.
 *
 * A `head: true` count for the same reason `countAnalysesMissingEmbedding` is
 * one: counting through the other function would drag every untagged article's
 * full body over the wire to produce an integer.
 */
export async function countAnalysesMissingTopics(): Promise<number> {
  const { count, error } = await createServiceClient()
    .from("article_analyses")
    .select("id", { count: "exact", head: true })
    .containedBy("topics", []);

  if (error) {
    throw new Error(`countAnalysesMissingTopics failed: ${error.message}`);
  }

  return count ?? 0;
}

export type SaveTopicsResult =
  | { status: "saved" }
  | { status: "update-failed"; message: string };

/**
 * Backfills one analysis's topics.
 *
 * Unlike `saveEmbedding`, this does not touch `analyzed_at`. Topics decide which
 * chip an article appears under, not whether it is fit to publish — an article
 * with no topics is a complete, readable article that is simply absent from the
 * filtered views. Withholding it from the site over a missing tag would be the
 * worse trade, and restamping an old article as analyzed today would lie to the
 * details page.
 */
export async function saveTopics(
  articleId: string,
  topics: string[],
): Promise<SaveTopicsResult> {
  const { error } = await createServiceClient()
    .from("article_analyses")
    .update({ topics })
    .eq("article_id", articleId);

  if (error) {
    return { status: "update-failed", message: error.message };
  }

  return { status: "saved" };
}
