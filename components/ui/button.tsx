import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "outline" | "text";

const BASE_CLASSES =
  "inline-flex items-center justify-center gap-2 rounded-md px-6 py-2.5 text-body-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none";

// The reference sheet draws Outline once per row, but Primary/Outline and
// Secondary/Outline render identically — collapsed here into one variant.
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-foreground text-background hover:bg-foreground/90 disabled:bg-surface-strong disabled:text-muted-foreground",
  secondary:
    "border border-border bg-background text-foreground hover:bg-surface disabled:bg-background disabled:text-muted-foreground",
  outline:
    "border border-foreground bg-transparent text-foreground hover:bg-surface disabled:border-border disabled:text-muted-foreground",
  text: "bg-transparent text-foreground hover:text-accent disabled:text-muted-foreground",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(BASE_CLASSES, VARIANT_CLASSES[variant], className)}
      {...props}
    />
  );
}
