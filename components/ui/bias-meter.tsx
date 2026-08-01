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

const SIZE_CLASSES = {
  sm: { bar: "h-6", label: "text-caption" },
  md: { bar: "h-7", label: "text-body-sm" },
} as const;

const COMPACT_CLASSES = {
  bar: "h-5",
  label: "text-caption font-semibold",
};

// Below this width a label is clipped rather than readable, so it is dropped
// and the segment relies on the aria-label for meaning. The compact left label
// ("L 20%") is far narrower than the full one, so it survives smaller shares.
const MIN_LABEL_PERCENT = 12;
const MIN_COMPACT_LABEL_PERCENT = 9;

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
    { key: "right", label: "Right", value: right, className: "bg-bias-right text-white" },
  ];

  const sizes = compact ? COMPACT_CLASSES : SIZE_CLASSES[size];
  const minLabelPercent = compact
    ? MIN_COMPACT_LABEL_PERCENT
    : MIN_LABEL_PERCENT;

  return (
    <div className={cn("w-full", className)}>
      <div
        className={cn(
          "flex w-full overflow-hidden rounded-sm",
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
              "flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap px-1 font-medium",
              sizes.label,
              segment.className,
            )}
          >
            {segment.value >= minLabelPercent
              ? `${segment.label} ${segment.value}%`
              : null}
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
