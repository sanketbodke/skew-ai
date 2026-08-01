import { RelatedStoryCard } from "@/components/news/related-story-card";
import type { HomeArticle } from "@/lib/news/types";

export interface RelatedStoriesProps {
  articles: HomeArticle[];
}

/**
 * Similar articles, capped at 5 by AGENTS.md §20. The caller omits the section
 * entirely when there is nothing similar, matching the "no embedding, no
 * section" rule.
 */
export function RelatedStories({ articles }: RelatedStoriesProps) {
  if (articles.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="related-stories-heading"
      className="border-t border-divider pt-6"
    >
      <h2 id="related-stories-heading" className="text-h4 font-semibold">
        Related Stories
      </h2>

      <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2">
        {articles.map((article) => (
          <RelatedStoryCard key={article.id} article={article} />
        ))}
      </div>
    </section>
  );
}
