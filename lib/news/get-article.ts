import { MOCK_ARTICLES } from "@/lib/news/mock-articles";
import type { ArticleDetail } from "@/lib/news/types";

/**
 * Reads one analyzed article with its full analysis for the details page.
 *
 * This is the seam for the database layer (AGENTS.md §5): today it resolves a
 * fixture, later it becomes a Supabase query joining `articles`,
 * `article_analyses` and `sources`. Callers only ever await
 * `ArticleDetail | null`, so the swap is contained to this file.
 */
export async function getArticleById(
  id: string,
): Promise<ArticleDetail | null> {
  return MOCK_ARTICLES.find((article) => article.id === id) ?? null;
}
