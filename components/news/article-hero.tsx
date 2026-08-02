import { ArticleImage } from "@/components/news/article-image";

export interface ArticleHeroProps {
  imageUrl: string | null;
  sourceName: string;
  /** Drives the fallback panel when the image cannot be loaded. */
  title: string;
}

// The article column is ~625px at the 1280px container and full width below `lg`.
const IMAGE_SIZES = "(min-width: 1024px) 640px, 100vw";

/**
 * Hero image and its credit line. SKEW stores no caption or photographer, so
 * the credit attributes the source rather than inventing one.
 */
export function ArticleHero({ imageUrl, sourceName, title }: ArticleHeroProps) {
  return (
    <figure>
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md bg-surface-strong">
        <ArticleImage
          src={imageUrl}
          alt=""
          title={title}
          sizes={IMAGE_SIZES}
          priority
        />
      </div>
      {/* Only claim a photo when there is one — the fallback panel is ours, not
          the publisher's, and crediting them for it would be wrong. */}
      {imageUrl ? (
        <figcaption className="mt-2 text-caption text-muted-foreground">
          Photo via {sourceName}
        </figcaption>
      ) : null}
    </figure>
  );
}
