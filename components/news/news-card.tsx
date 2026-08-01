import Image from "next/image";
import Link from "next/link";
import { Info, Newspaper } from "lucide-react";

import { Badge, type BadgeTone } from "@/components/ui/badge";
import { BiasMeter } from "@/components/ui/bias-meter";
import { formatConfidence, formatPublishedDate, titleCase } from "@/lib/format";
import type { BiasLabel, HomeArticle } from "@/lib/news/types";
import { cn } from "@/lib/utils";

export interface NewsCardProps {
  article: HomeArticle;
  /** Set on above-the-fold cards so their image is not lazy-loaded. */
  priority?: boolean;
  className?: string;
}

/** `mixed` and `unclear` have no side, so they stay neutral. */
const BIAS_TONES: Record<BiasLabel, BadgeTone> = {
  left: "left",
  center: "center",
  right: "right",
  mixed: "neutral",
  unclear: "neutral",
};

// The grid is 1 / 2 / 3 columns, so a card is roughly the full viewport, half,
// then a third of the 1280px container.
const IMAGE_SIZES = "(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw";

export function NewsCard({ article, priority = false, className }: NewsCardProps) {
  const { analysis, source } = article;

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm transition-shadow hover:shadow-md",
        className,
      )}
    >
      <div className="relative aspect-[16/9] w-full bg-surface-strong">
        {article.imageUrl ? (
          <Image
            src={article.imageUrl}
            alt=""
            fill
            sizes={IMAGE_SIZES}
            priority={priority}
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Newspaper className="size-8" aria-hidden />
          </div>
        )}
        {/* Framing is AI-estimated, not objective — the badge marks that. */}
        <span
          className="absolute right-2.5 top-2.5 rounded-full bg-background/90 p-1 text-foreground shadow-sm"
          title="Framing is AI-estimated"
        >
          <Info className="size-3.5" aria-hidden />
          <span className="sr-only">Framing is AI-estimated</span>
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <p className="text-caption">
          <span className="font-semibold">{source.name}</span>
          <span className="text-muted-foreground">
            {" · "}
            {formatPublishedDate(article.publishedAt)}
          </span>
        </p>

        <h3 className="text-h4 font-bold leading-[1.3] text-balance">
          <Link
            href={`/news/${article.id}`}
            className="transition-colors hover:text-accent"
          >
            {article.title}
          </Link>
        </h3>

        <BiasMeter
          left={analysis.leftPercentage}
          center={analysis.centerPercentage}
          right={analysis.rightPercentage}
          compact
          className="mt-auto"
        />

        <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
          <Badge>{titleCase(analysis.sentimentLabel)}</Badge>
          <Badge
            tone={BIAS_TONES[analysis.biasLabel]}
            title="AI-estimated political framing"
          >
            {titleCase(analysis.biasLabel)}
          </Badge>
          <span>{formatConfidence(analysis.confidence)} confidence</span>
        </div>
      </div>
    </article>
  );
}
