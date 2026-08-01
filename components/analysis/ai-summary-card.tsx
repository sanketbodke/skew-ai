import { AnalysisCard } from "@/components/analysis/analysis-card";
import { Button } from "@/components/ui/button";
import { formatPublishedDate, splitIntoBlocks } from "@/lib/format";
import type { ArticleAnalysisDetail } from "@/lib/news/types";

export interface AiSummaryCardProps {
  analysis: ArticleAnalysisDetail;
  /** ISO-8601 UTC `articles.analyzed_at`. */
  analyzedAt: string;
}

/**
 * The neutral summary. It is stored as one text field, so several blocks render
 * as the reference's bullet list and a single block renders as a paragraph —
 * both shapes of AI output display correctly with no change here.
 */
export function AiSummaryCard({ analysis, analyzedAt }: AiSummaryCardProps) {
  const points = splitIntoBlocks(analysis.summary);

  return (
    <AnalysisCard title="AI Summary" hint="Generated from the article text">
      <p className="mt-2 text-caption text-muted-foreground">
        Generated {formatPublishedDate(analyzedAt)} · {analysis.model}
      </p>

      {points.length > 1 ? (
        <ul className="mt-4 flex list-disc flex-col gap-3 pl-4 text-body-sm">
          {points.map((point, index) => (
            <li key={index}>{point}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-body-sm">{points[0] ?? analysis.summary}</p>
      )}

      <p className="mt-4 text-caption text-muted-foreground">
        {analysis.disclaimer}
      </p>

      {/* Reference-comp affordance; feedback collection is out of scope. */}
      <Button variant="secondary" className="mt-4 w-full">
        Provide Feedback
      </Button>
    </AnalysisCard>
  );
}
