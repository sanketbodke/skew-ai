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
  className?: string;
}

const SIZE_CLASSES = {
  sm: { bar: "h-6", label: "text-caption" },
  md: { bar: "h-7", label: "text-body-sm" },
} as const;

// Below this width a label is clipped rather than readable, so it is dropped
// and the segment relies on the aria-label for meaning.
const MIN_LABEL_PERCENT = 12;

export function BiasMeter({
  left,
  center,
  right,
  showScale = false,
  size = "md",
  className,
}: BiasMeterProps) {
  const total = left + center + right;

  if (process.env.NODE_ENV !== "production" && Math.abs(total - 100) > 0.5) {
    console.warn(
      `BiasMeter: left/center/right total ${total}, expected 100. Segments are rendered proportionally.`,
    );
  }

  const segments = [
    { key: "left", label: "Left", value: left, className: "bg-bias-left text-white" },
    {
      key: "center",
      label: "Center",
      value: center,
      className: "bg-bias-center text-foreground",
    },
    { key: "right", label: "Right", value: right, className: "bg-bias-right text-white" },
  ];

  const sizes = SIZE_CLASSES[size];

  return (
    <div className={cn("w-full", className)}>
      <div
        className={cn("flex w-full overflow-hidden rounded-sm", sizes.bar)}
        role="img"
        aria-label={`AI-estimated political framing: left ${left}%, center ${center}%, right ${right}%`}
      >
        {segments.map((segment) => (
          <div
            key={segment.key}
            style={{ width: `${total > 0 ? (segment.value / total) * 100 : 0}%` }}
            className={cn(
              "flex items-center justify-center overflow-hidden whitespace-nowrap px-1 font-medium",
              sizes.label,
              segment.className,
            )}
          >
            {segment.value >= MIN_LABEL_PERCENT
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
