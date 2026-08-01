import { Info } from "lucide-react";

import { BiasMeter } from "@/components/ui/bias-meter";
import { formatConfidence } from "@/lib/format";
import type { ArticleAnalysisSummary } from "@/lib/news/types";

export interface BiasDistributionProps {
  analysis: ArticleAnalysisSummary;
}

/**
 * The full-width framing split under the hero image. Percentages render exactly
 * as stored — the pipeline guarantees they total 100 (AGENTS.md §19).
 */
export function BiasDistribution({ analysis }: BiasDistributionProps) {
  return (
    <section
      aria-labelledby="bias-distribution-heading"
      className="rounded-lg border border-border bg-background p-4"
    >
      <div className="flex items-center gap-1.5">
        <h2
          id="bias-distribution-heading"
          className="text-body-sm font-semibold"
        >
          Bias Distribution
        </h2>
        <span className="text-muted-foreground" title="Framing is AI-estimated">
          <Info className="size-3.5" aria-hidden />
          <span className="sr-only">Framing is AI-estimated</span>
        </span>
      </div>

      <BiasMeter
        left={analysis.leftPercentage}
        center={analysis.centerPercentage}
        right={analysis.rightPercentage}
        outlined
        className="mt-3"
      />

      <p className="mt-3 text-caption text-muted-foreground">
        AI-estimated framing · {formatConfidence(analysis.confidence)} confidence
      </p>
    </section>
  );
}
