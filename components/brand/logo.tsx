import { cn } from "@/lib/utils";

export interface LogoProps {
  /** Show "Balanced news coverage, powered by AI." beneath the mark. */
  withTagline?: boolean;
  /**
   * Draws the mark for the dark bands (the footer, the utility bar).
   *
   * Uses `band-foreground`, not `background`. Those bands are dark in *both*
   * themes, so a mark painted in `background` would turn dark-on-dark the moment
   * the dark theme flipped that token.
   */
  inverted?: boolean;
  /** `lg` is the brand-sheet lockup; `sm` fits the header and footer bands. */
  size?: "sm" | "lg";
  /** `start` left-aligns the lockup and tagline for inline use. */
  align?: "start" | "center";
  className?: string;
}

const SIZE_CLASSES = {
  sm: { word: "text-h2", sub: "text-body-sm", subOffset: "-mt-0.5" },
  lg: { word: "text-h1", sub: "text-h4", subOffset: "-mt-1" },
} as const;

export function Logo({
  withTagline = false,
  inverted = false,
  size = "lg",
  align = "center",
  className,
}: LogoProps) {
  const sizes = SIZE_CLASSES[size];

  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        align === "center" ? "items-center" : "items-start",
        className,
      )}
    >
      {/* Heavy lowercase wordmark with "News" tucked under its right edge,
          matching the reference lockup. */}
      <div className="flex flex-col items-end leading-none">
        <span
          className={cn(
            "font-bold tracking-tight lowercase",
            sizes.word,
            inverted ? "text-band-foreground" : "text-foreground",
          )}
        >
          skew
        </span>
        <span
          className={cn(
            sizes.sub,
            sizes.subOffset,
            inverted ? "text-band-foreground" : "text-foreground",
          )}
        >
          News
        </span>
      </div>
      {withTagline ? (
        <p
          className={cn(
            "max-w-[16rem] text-body-md",
            align === "center" ? "text-center" : "text-left",
            inverted ? "text-band-foreground/70" : "text-muted-foreground",
          )}
        >
          Balanced news coverage, powered by AI.
        </p>
      ) : null}
    </div>
  );
}
