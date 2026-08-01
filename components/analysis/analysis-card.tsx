import type { ReactNode } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

export interface AnalysisCardProps {
  title: string;
  /** Explains what the card shows; also the info icon's accessible name. */
  hint: string;
  children: ReactNode;
  className?: string;
}

/** Shared shell for the analysis sidebar cards on the news details page. */
export function AnalysisCard({
  title,
  hint,
  children,
  className,
}: AnalysisCardProps) {
  return (
    <section
      className={cn(
        "rounded-lg border border-border bg-background p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-h4 font-semibold">{title}</h2>
        <span className="shrink-0 text-muted-foreground" title={hint}>
          <Info className="size-4" aria-hidden />
          <span className="sr-only">{hint}</span>
        </span>
      </div>

      {children}
    </section>
  );
}
