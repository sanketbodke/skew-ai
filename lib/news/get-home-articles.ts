import { MOCK_HOME_ARTICLES } from "@/lib/news/mock-articles";
import type { HomeArticle } from "@/lib/news/types";

/** Cards shown on the home grid when no explicit limit is passed. */
export const HOME_ARTICLE_LIMIT = 12;

/**
 * Reads the analyzed articles the home page renders, newest first.
 *
 * This is the seam for the database layer (AGENTS.md §5): today it returns
 * fixtures, later it becomes a Supabase query that selects analyzed articles
 * joined to `article_analyses` and `sources`. Callers only ever await
 * `HomeArticle[]`, so the swap is contained to this file.
 */
export async function getHomeArticles(
  limit: number = HOME_ARTICLE_LIMIT,
): Promise<HomeArticle[]> {
  return [...MOCK_HOME_ARTICLES]
    .sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    )
    .slice(0, limit);
}
