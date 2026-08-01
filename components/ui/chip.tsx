import type { ButtonHTMLAttributes } from "react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";

export type ChipVariant = "outline" | "filled";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Outlined pill from the reference sheet; `filled` is the topic-rail style. */
  variant?: ChipVariant;
  /** Darker fill, matching the emphasised chips in the reference sheet. */
  selected?: boolean;
  /** Show the trailing `+` affordance. */
  withAdd?: boolean;
}

const VARIANT_CLASSES: Record<ChipVariant, { idle: string; selected: string }> = {
  outline: {
    idle: "border-border bg-background text-foreground hover:bg-surface",
    selected: "border-border bg-surface-strong text-foreground",
  },
  filled: {
    idle: "border-transparent bg-surface-strong text-foreground hover:bg-divider",
    selected: "border-transparent bg-foreground text-background",
  },
};

export function Chip({
  variant = "outline",
  selected = false,
  withAdd = true,
  className,
  children,
  type = "button",
  ...props
}: ChipProps) {
  const variants = VARIANT_CLASSES[variant];

  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-body-sm transition-colors",
        selected ? variants.selected : variants.idle,
        className,
      )}
      {...props}
    >
      {children}
      {withAdd ? <Plus className="size-3.5" aria-hidden /> : null}
    </button>
  );
}
