"use client";

import Link from "next/link";
import posthog from "posthog-js";

import { ArticleImage } from "@/components/news/article-image";
import { formatPublishedDate } from "@/lib/format";
import type { HomeArticle } from "@/lib/news/types";

export interface RelatedStoryCardProps {
  article: HomeArticle;
}

export function RelatedStoryCard({ article }: RelatedStoryCardProps) {
  return (
    <article className="flex gap-3">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-sm bg-surface-strong">
        <ArticleImage
          src={article.imageUrl}
          alt=""
          title={article.title}
          sizes="56px"
        />
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-caption text-muted-foreground">
          {article.source.name}
        </p>
        <h3 className="text-body-sm font-semibold leading-snug">
          <Link
            href={`/news/${article.id}`}
            className="line-clamp-2 transition-colors hover:text-accent"
            onClick={() =>
              posthog.capture("related_article_opened", {
                article_id: article.id,
                source_name: article.source.name,
                entry_point: "related_stories",
              })
            }
          >
            {article.title}
          </Link>
        </h3>
        <p className="text-caption text-muted-foreground">
          {formatPublishedDate(article.publishedAt)}
        </p>
      </div>
    </article>
  );
}
