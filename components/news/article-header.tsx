import { Bookmark, MoreHorizontal, Share2 } from "lucide-react";

import { formatPublishedDate, formatReadTime } from "@/lib/format";
import type { ArticleDetail } from "@/lib/news/types";

export interface ArticleHeaderProps {
  article: ArticleDetail;
}

/**
 * Kicker, headline and byline. SKEW stores no author or read time, so the
 * byline names the source and the read time is derived from the body.
 * Save / Share / More are reference-comp affordances outside the SKEW scope
 * (AGENTS.md §1), so they render inert rather than linking anywhere.
 */
export function ArticleHeader({ article }: ArticleHeaderProps) {
  return (
    <header>
      <p className="text-caption text-muted-foreground">{article.source.name}</p>

      <h1 className="mt-3 text-h2 text-balance sm:text-h1">{article.title}</h1>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
          <span className="font-medium">By {article.source.name}</span>
          <span className="text-divider" aria-hidden>
            |
          </span>
          <span className="text-muted-foreground">
            {formatPublishedDate(article.publishedAt)}
          </span>
          <span className="text-divider" aria-hidden>
            |
          </span>
          <span className="text-muted-foreground">
            {formatReadTime(article.rawText)}
          </span>
        </p>

        <div className="flex items-center gap-4 text-body-sm text-muted-foreground">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
          >
            Save
            <Bookmark className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
          >
            Share
            <Share2 className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className="transition-colors hover:text-foreground"
          >
            <MoreHorizontal className="size-4" aria-hidden />
            <span className="sr-only">More actions</span>
          </button>
        </div>
      </div>
    </header>
  );
}
