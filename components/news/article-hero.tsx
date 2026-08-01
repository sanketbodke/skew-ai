import Image from "next/image";
import { Newspaper } from "lucide-react";

export interface ArticleHeroProps {
  imageUrl: string | null;
  sourceName: string;
}

// The article column is ~625px at the 1280px container and full width below `lg`.
const IMAGE_SIZES = "(min-width: 1024px) 640px, 100vw";

/**
 * Hero image and its credit line. SKEW stores no caption or photographer, so
 * the credit attributes the source rather than inventing one.
 */
export function ArticleHero({ imageUrl, sourceName }: ArticleHeroProps) {
  return (
    <figure>
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md bg-surface-strong">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt=""
            fill
            sizes={IMAGE_SIZES}
            priority
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Newspaper className="size-10" aria-hidden />
          </div>
        )}
      </div>
      <figcaption className="mt-2 text-caption text-muted-foreground">
        Photo via {sourceName}
      </figcaption>
    </figure>
  );
}
