import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** Neutral for sentiment labels; left/center/right tint framing labels. */
export type BadgeTone = "neutral" | "left" | "center" | "right";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-border bg-surface text-muted-foreground",
  left: "border-bias-left/20 bg-bias-left/10 text-bias-left",
  center: "border-border bg-surface-strong text-foreground",
  right: "border-bias-right/20 bg-bias-right/10 text-bias-right",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-caption font-medium",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
