import { cn } from "@/lib/utils";

/** AI-estimated political framing split. The three values must total 100. */
export interface BiasBreakdown {
  left: number;
  center: number;
  right: number;
}

export interface BiasMeterProps extends BiasBreakdown {
  /** Render the 0% / 50% / 100% axis beneath the bar. */
  showScale?: boolean;
  size?: "sm" | "md";
  /**
   * Card presentation from the home-page reference: shorter bar, abbreviated
   * left label, and a white center segment outlined so the bar reads against a
   * white card. `size` is ignored when set, and `outlined` is implied.
   */
  compact?: boolean;
  /**
   * Bordered bar with a white center segment, for panels drawn on a white
   * surface. Unlike `compact` it keeps the full "Left 20%" labels and the
   * `size` bar height — the Bias Distribution panel on the details page.
   */
  outlined?: boolean;
  className?: string;
}

// Padding scales with the bar: the taller the bar, the more room a label needs
// on either side before it reads as sitting *in* its segment rather than
// against the boundary.
const SIZE_CLASSES = {
  sm: { bar: "h-7", label: "text-caption", pad: "px-2" },
  md: { bar: "h-8", label: "text-body-sm", pad: "px-2.5" },
} as const;

const COMPACT_CLASSES = {
  bar: "h-6",
  label: "text-caption font-semibold",
  pad: "px-2",
};

// A label only reads as sitting *inside* its segment if the segment is wide
// enough for the text plus the padding above. Below that it overflows and clips
// flush against both edges, which looks like a bug rather than a tight fit — so
// the label steps down instead:
//
//   wide enough        -> "Right 15%"
//   too narrow for that -> "15%"
//   too narrow for that -> nothing, and the segment relies on its colour and
//                          the bar's aria-label for meaning.
//
// Compact bars sit on ~350px cards, so their full labels need a larger *share*
// of the bar than the roomier detail-page one does, despite being shorter.
const MIN_LABEL_PERCENT = 14;
const MIN_COMPACT_LABEL_PERCENT = 18;
const MIN_PERCENT_ONLY_PERCENT = 8;

/** Widest label that fits this segment, or null when even the percentage won't. */
function segmentLabel(
  label: string,
  value: number,
  minLabelPercent: number,
): string | null {
  if (value >= minLabelPercent) {
    return `${label} ${value}%`;
  }

  if (value >= MIN_PERCENT_ONLY_PERCENT) {
    return `${value}%`;
  }

  return null;
}

export function BiasMeter({
  left,
  center,
  right,
  showScale = false,
  size = "md",
  compact = false,
  outlined = false,
  className,
}: BiasMeterProps) {
  const total = left + center + right;
  const isOutlined = outlined || compact;

  if (process.env.NODE_ENV !== "production" && Math.abs(total - 100) > 0.5) {
    console.warn(
      `BiasMeter: left/center/right total ${total}, expected 100. Segments are rendered proportionally.`,
    );
  }

  const segments = [
    {
      key: "left",
      label: compact ? "L" : "Left",
      value: left,
      className: "bg-bias-left text-white",
    },
    {
      key: "center",
      label: "Center",
      value: center,
      className: isOutlined
        ? "bg-background text-foreground"
        : "bg-bias-center text-foreground",
    },
    {
      key: "right",
      // Abbreviated on cards for the same reason as "L": the right segment is
      // usually the narrowest, and "Right 15%" does not fit one.
      label: compact ? "R" : "Right",
      value: right,
      className: "bg-bias-right text-white",
    },
  ];

  const sizes = compact ? COMPACT_CLASSES : SIZE_CLASSES[size];
  const minLabelPercent = compact
    ? MIN_COMPACT_LABEL_PERCENT
    : MIN_LABEL_PERCENT;

  return (
    <div className={cn("w-full", className)}>
      <div
        className={cn(
          "flex w-full overflow-hidden rounded-md",
          sizes.bar,
          isOutlined ? "border border-border" : null,
        )}
        role="img"
        aria-label={`AI-estimated political framing: left ${left}%, center ${center}%, right ${right}%`}
      >
        {segments.map((segment) => (
          <div
            key={segment.key}
            style={{ width: `${total > 0 ? (segment.value / total) * 100 : 0}%` }}
            className={cn(
              // `min-w-0` stops the label's intrinsic width from widening the
              // segment past its share — narrow segments clip instead.
              "flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap font-medium",
              sizes.pad,
              sizes.label,
              segment.className,
            )}
          >
            {segmentLabel(segment.label, segment.value, minLabelPercent)}
          </div>
        ))}
      </div>
      {showScale ? (
        <div
          className={cn(
            "mt-1 flex justify-between text-caption text-muted-foreground",
          )}
          aria-hidden
        >
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
      ) : null}
    </div>
  );
}
