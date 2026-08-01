import type { ButtonHTMLAttributes } from "react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Darker fill, matching the emphasised chips in the reference sheet. */
  selected?: boolean;
  /** Show the trailing `+` affordance. */
  withAdd?: boolean;
}

export function Chip({
  selected = false,
  withAdd = true,
  className,
  children,
  type = "button",
  ...props
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-body-sm transition-colors",
        selected
          ? "bg-surface-strong text-foreground"
          : "bg-background text-foreground hover:bg-surface",
        className,
      )}
      {...props}
    >
      {children}
      {withAdd ? <Plus className="size-3.5" aria-hidden /> : null}
    </button>
  );
}
