import { AnalysisCard } from "@/components/analysis/analysis-card";
import { Button } from "@/components/ui/button";
import { formatConfidence, titleCase } from "@/lib/format";
import type { ArticleAnalysisDetail, BiasLabel } from "@/lib/news/types";
import { cn } from "@/lib/utils";

export interface BiasAnalysisCardProps {
  analysis: ArticleAnalysisDetail;
}

/** `mixed` and `unclear` have no side, so the headline figure stays neutral. */
const LABEL_COLORS: Record<BiasLabel, string> = {
  left: "text-bias-left",
  center: "text-foreground",
  right: "text-bias-right",
  mixed: "text-foreground",
  unclear: "text-foreground",
};

export function BiasAnalysisCard({ analysis }: BiasAnalysisCardProps) {
  const rows = [
    { label: "Left", value: analysis.leftPercentage, fill: "bg-bias-left" },
    // `bias-center` is the same grey as the track, so the neutral fill is a
    // tint of the text colour — visible without introducing a fourth hue.
    { label: "Center", value: analysis.centerPercentage, fill: "bg-foreground/25" },
    { label: "Right", value: analysis.rightPercentage, fill: "bg-bias-right" },
  ];

  // The reference draws the dominant row's bar full-width and scales the others
  // against it; the figures beside them are the true stored percentages.
  const largest = Math.max(...rows.map((row) => row.value));

  const headlineValue =
    analysis.biasLabel === "left"
      ? analysis.leftPercentage
      : analysis.biasLabel === "center"
        ? analysis.centerPercentage
        : analysis.biasLabel === "right"
          ? analysis.rightPercentage
          : largest;

  return (
    <AnalysisCard
      title="Bias Analysis"
      hint="Framing is AI-estimated from the article text"
    >
      <p className="mt-4 text-caption text-muted-foreground">Overall Bias</p>
      <p className={cn("mt-1 text-h2", LABEL_COLORS[analysis.biasLabel])}>
        {titleCase(analysis.biasLabel)} {headlineValue}%
      </p>
      <p className="mt-1 text-caption text-muted-foreground">
        AI-estimated · {formatConfidence(analysis.confidence)} confidence
      </p>

      <dl className="mt-4 flex flex-col gap-2.5 border-t border-divider pt-4">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-3">
            <dt className="w-14 shrink-0 text-body-sm">{row.label}</dt>
            <dd className="flex flex-1 items-center gap-3">
              <span className="w-9 shrink-0 text-body-sm">{row.value}%</span>
              {/* Decorative — the figure beside it already states the value. */}
              <span
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-strong"
                aria-hidden
              >
                <span
                  className={cn("block h-full rounded-full", row.fill)}
                  style={{
                    width: `${largest > 0 ? (row.value / largest) * 100 : 0}%`,
                  }}
                />
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-4 border-t border-divider pt-4 text-body-sm text-muted-foreground">
        {analysis.framingNotes}
      </p>

      {/* Reference-comp affordance; the explainer page is out of scope. */}
      <Button variant="secondary" className="mt-4 w-full">
        How We Analyze Bias
      </Button>
    </AnalysisCard>
  );
}
