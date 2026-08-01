import { cn } from "@/lib/utils";

export interface LogoProps {
  /** Show "Balanced news coverage, powered by AI." beneath the mark. */
  withTagline?: boolean;
  /** Inverts the mark for use on the dark footer. */
  inverted?: boolean;
  className?: string;
}

export function Logo({
  withTagline = false,
  inverted = false,
  className,
}: LogoProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      {/* Heavy lowercase wordmark with "News" tucked under its right edge,
          matching the reference lockup. */}
      <div className="flex flex-col items-end leading-none">
        <span
          className={cn(
            "text-h1 font-bold tracking-tight lowercase",
            inverted ? "text-background" : "text-foreground",
          )}
        >
          skew
        </span>
        <span
          className={cn(
            "text-h4 -mt-1",
            inverted ? "text-background" : "text-foreground",
          )}
        >
          News
        </span>
      </div>
      {withTagline ? (
        <p
          className={cn(
            "max-w-[16rem] text-center text-body-md",
            inverted ? "text-background/70" : "text-muted-foreground",
          )}
        >
          Balanced news coverage, powered by AI.
        </p>
      ) : null}
    </div>
  );
}
