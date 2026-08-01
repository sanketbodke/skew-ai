import { MOCK_ARTICLES } from "@/lib/news/mock-articles";
import type { HomeArticle } from "@/lib/news/types";

/** AGENTS.md §20 fixes the related-articles cap at 5. */
export const RELATED_ARTICLE_LIMIT = 5;

/**
 * Reads the articles most similar to the one being read, newest first.
 *
 * This is the seam for the vector layer (AGENTS.md §20): today it returns the
 * other fixtures in publication order, later it becomes the pgvector query that
 * orders `article_analyses` by cosine distance (`<=>`) to this article's
 * embedding. The signature stays `HomeArticle[]`, so the card does not change.
 * An empty result means the section is not rendered — the same behaviour as an
 * article with no embedding.
 */
export async function getRelatedArticles(
  articleId: string,
  limit: number = RELATED_ARTICLE_LIMIT,
): Promise<HomeArticle[]> {
  return MOCK_ARTICLES.filter((article) => article.id !== articleId)
    .sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    )
    .slice(0, limit);
}
