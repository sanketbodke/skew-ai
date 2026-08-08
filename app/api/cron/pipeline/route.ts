import { allowCronRequest } from "@/lib/api/cron-auth";
import { runAnalysis } from "@/lib/pipeline/analyze";
import { processScheduledResults } from "@/lib/pipeline/schedule";
import type { CronPipelineSummary } from "@/lib/pipeline/types";

/**
 * `GET /api/cron/pipeline` — the automatic hourly pipeline (AGENTS.md §18).
 *
 * GET is the one documented exception to §14's POST-for-mutations rule: Vercel
 * Cron always issues GET requests. It is internal only — protected by
 * `CRON_SECRET`, never by `SKEW_ADMIN_SECRET`, and not callable by a browser in
 * production.
 *
 * Two steps in sequence, per §18:
 *
 *   1. Process completed Oxylabs job results into articles.
 *   2. Analyze (and embed) everything still pending.
 *
 * **Step two runs even when step one fails.** §18 rule 6 is explicit about this,
 * and the reason is concrete: pre-existing unanalyzed articles have nothing to do
 * with whether Oxylabs answered this minute, and skipping analysis would strand
 * them until someone noticed.
 *
 * Thin by design (§5): both steps are pipeline functions. This handler decides
 * only what runs, in what order, and what an outcome means.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Both steps back to back: scraping detail pages, then one model call per pending
// article. Note that Vercel's Hobby plan caps function duration well below this.
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  if (!allowCronRequest(request)) {
    // No detail: an unauthenticated caller learns nothing about what is here.
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  console.info("[cron] pipeline-started — processing scheduled results, then analysis");

  const summary: CronPipelineSummary = {
    status: "completed",
    process: null,
    processError: null,
    analysis: null,
    analysisError: null,
    durationMs: 0,
  };

  // Step one, in its own try/catch precisely so a failure cannot skip step two.
  try {
    summary.process = await processScheduledResults();
    console.info(
      `[cron] process-complete — ${summary.process.articlesInserted} article(s) inserted from ${summary.process.jobsProcessed} job(s)`,
    );
  } catch (cause) {
    summary.processError =
      cause instanceof Error ? cause.message : "unknown error";
    console.error(`[cron] process-failed — ${summary.processError}`);
  }

  // Step two, unconditionally (§18 rule 6).
  try {
    summary.analysis = await runAnalysis();
    console.info(
      `[cron] analysis-complete — ${summary.analysis.analyzed} analyzed, ${summary.analysis.backfilled} embedding(s) backfilled`,
    );
  } catch (cause) {
    summary.analysisError =
      cause instanceof Error ? cause.message : "unknown error";
    console.error(`[cron] analysis-failed — ${summary.analysisError}`);
  }

  summary.durationMs = Date.now() - startedAt;

  const failures = [summary.processError, summary.analysisError].filter(
    (error) => error !== null,
  ).length;

  // Both steps down is a failed tick worth alerting on; one down is degraded but
  // still did half the work, and reporting it as a 500 would hide that.
  summary.status =
    failures === 2 ? "failed" : failures === 1 ? "partial" : "completed";

  console.info("[cron] pipeline summary", summary);

  return Response.json(summary, {
    status: summary.status === "failed" ? 500 : 200,
  });
}

/**
 * §18 fixes this route to GET because Vercel Cron only issues GET. Anything else
 * is a mistake worth naming.
 */
export function POST(): Response {
  return Response.json(
    {
      error:
        "GET /api/cron/pipeline is cron-only and uses CRON_SECRET. For a manual run use POST /api/oxylabs/scheduled-results/process then POST /api/analyze (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "GET" } },
  );
}
