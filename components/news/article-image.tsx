"use client";

import { useState } from "react";
import Image from "next/image";
import {
  Activity,
  Briefcase,
  CloudRain,
  Cpu,
  Landmark,
  Newspaper,
  Shield,
  Trophy,
  type LucideIcon,
} from "lucide-react";

import {
  describeArticleVisual,
  type ArticleTopic,
} from "@/lib/news/placeholder";

/**
 * An article image that degrades into a topic panel instead of a broken box.
 *
 * This is a Client Component because the failure it handles cannot be detected
 * on the server: a URL that returns 200 when the article is scraped can expire,
 * move, or start refusing hotlinks weeks later. Only the browser knows the image
 * did not load, and only `onError` can tell us.
 *
 * It is the *only* client boundary in the card — the cards themselves stay
 * server-rendered, and `lib/news/placeholder.ts` is pure so it can be bundled
 * here safely.
 */

const TOPIC_ICONS: Record<ArticleTopic, LucideIcon> = {
  politics: Landmark,
  conflict: Shield,
  climate: CloudRain,
  business: Briefcase,
  health: Activity,
  sport: Trophy,
  tech: Cpu,
  general: Newspaper,
};

export interface ArticleImageProps {
  /** `null` when the article has no stored image at all. */
  src: string | null;
  alt: string;
  /** Drives the fallback's topic and colours. */
  title: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}

export function ArticleImage({
  src,
  alt,
  title,
  sizes,
  priority,
  className = "object-cover",
}: ArticleImageProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={className}
        onError={() => setFailed(true)}
      />
    );
  }

  const { topic, from, to } = describeArticleVisual(title);
  const Icon = TOPIC_ICONS[topic];

  return (
    // Decorative: the headline sits directly beneath this panel in every call
    // site, so announcing anything here would just repeat it. Hence aria-hidden
    // and no alt text rather than a description of a picture that isn't one.
    <div
      aria-hidden
      className="flex h-full w-full items-center justify-center"
      style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
    >
      <Icon className="size-8 text-foreground/30" strokeWidth={1.5} />
    </div>
  );
}
