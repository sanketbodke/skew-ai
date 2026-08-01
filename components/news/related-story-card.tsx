import Image from "next/image";
import Link from "next/link";
import { Newspaper } from "lucide-react";

import { formatPublishedDate } from "@/lib/format";
import type { HomeArticle } from "@/lib/news/types";

export interface RelatedStoryCardProps {
  article: HomeArticle;
}

export function RelatedStoryCard({ article }: RelatedStoryCardProps) {
  return (
    <article className="flex gap-3">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-sm bg-surface-strong">
        {article.imageUrl ? (
          <Image
            src={article.imageUrl}
            alt=""
            fill
            sizes="56px"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Newspaper className="size-5" aria-hidden />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-caption text-muted-foreground">
          {article.source.name}
        </p>
        <h3 className="text-body-sm font-semibold leading-snug">
          <Link
            href={`/news/${article.id}`}
            className="line-clamp-2 transition-colors hover:text-accent"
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
