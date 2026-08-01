import { AnalysisCard } from "@/components/analysis/analysis-card";
import { Badge } from "@/components/ui/badge";
import { formatSentimentScore, titleCase } from "@/lib/format";
import type { ArticleAnalysisDetail } from "@/lib/news/types";

export interface SentimentCardProps {
  analysis: ArticleAnalysisDetail;
}

/**
 * Sentiment and the loaded terms the model flagged. This replaces the
 * reference's multi-outlet "Source Breakdown" card, which SKEW cannot fill —
 * an article has exactly one source (AGENTS.md §7).
 */
export function SentimentCard({ analysis }: SentimentCardProps) {
  const { loadedTerms } = analysis;

  return (
    <AnalysisCard
      title="Sentiment & Language"
      hint="Sentiment and loaded terms are AI-estimated"
    >
      <dl className="mt-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-body-sm text-muted-foreground">
            Overall sentiment
          </dt>
          <dd>
            <Badge>{titleCase(analysis.sentimentLabel)}</Badge>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-body-sm text-muted-foreground">Sentiment score</dt>
          <dd className="text-body-sm font-medium">
            {formatSentimentScore(analysis.sentimentScore)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 border-t border-divider pt-4">
        <h3 className="text-body-sm font-semibold">
          Loaded Terms{" "}
          <span className="font-normal text-muted-foreground">
            ({loadedTerms.length})
          </span>
        </h3>

        {loadedTerms.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2.5">
            {loadedTerms.map((term) => (
              <li key={term} className="flex items-start gap-2 text-body-sm">
                <span
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-bias-left/60"
                  aria-hidden
                />
                {term}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-caption text-muted-foreground">
            No loaded language detected.
          </p>
        )}
      </div>
    </AnalysisCard>
  );
}
