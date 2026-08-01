import Image from "next/image";
import Link from "next/link";
import { Bookmark, Clock, Info, Newspaper } from "lucide-react";

import { BiasMeter, type BiasBreakdown } from "@/components/ui/bias-meter";
import { cn } from "@/lib/utils";

export interface ArticleCardProps {
  title: string;
  excerpt: string;
  category: string;
  country?: string;
  bias: BiasBreakdown;
  timeAgo: string;
  readTime?: string;
  /** Remote hosts need an `images.remotePatterns` entry in next.config.ts. */
  imageUrl?: string;
  imageAlt?: string;
  href?: string;
  className?: string;
}

export function ArticleCard({
  title,
  excerpt,
  category,
  country,
  bias,
  timeAgo,
  readTime,
  imageUrl,
  imageAlt = "",
  href,
  className,
}: ArticleCardProps) {
  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border bg-background p-4 shadow-sm sm:flex-row",
        className,
      )}
    >
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-md bg-surface-strong sm:aspect-square sm:w-40">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={imageAlt}
            fill
            sizes="(min-width: 640px) 10rem, 100vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Newspaper className="size-8" aria-hidden />
          </div>
        )}
        {/* Framing is AI-estimated, not objective — the badge marks that. */}
        <span
          className="absolute right-2 top-2 rounded-full bg-background/90 p-1 text-muted-foreground shadow-sm"
          title="Framing is AI-estimated"
        >
          <Info className="size-3.5" aria-hidden />
          <span className="sr-only">Framing is AI-estimated</span>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-body-sm text-muted-foreground">
          {category}
          {country ? ` · ${country}` : null}
        </p>

        <h3 className="text-h3 text-balance">
          {href ? (
            <Link href={href} className="hover:text-accent transition-colors">
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>

        <p className="text-body-md text-muted-foreground">{excerpt}</p>

        <BiasMeter {...bias} size="sm" className="mt-1" />

        <div className="mt-1 flex flex-wrap items-center gap-4 text-body-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4" aria-hidden />
            {timeAgo}
          </span>
          {readTime ? (
            <span className="inline-flex items-center gap-1.5">
              <Bookmark className="size-4" aria-hidden />
              {readTime}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
