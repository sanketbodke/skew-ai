import { isAuthorized } from "@/lib/api/admin-auth";
import { MAX_ANALYSIS_BATCH_SIZE, runAnalysis } from "@/lib/pipeline/analyze";

/**
 * `POST /api/analyze` — the AI analysis trigger (AGENTS.md §14/§19).
 *
 * Thin by design (§5): authorize, parse the body, delegate to the pipeline,
 * respond. No SQL, no prompts, and no model calls live here.
 *
 * Synchronous — the run summary comes back in this response, so watching the
 * dev-server terminal (§17) and reading the response body show the same run.
 */

// The pipeline reaches Supabase and the model providers through Node APIs, not
// the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A full backfill is one model call per pending article. Note that Vercel's
// Hobby plan caps function duration well below this; local `next dev` has no cap.
export const maxDuration = 300;

interface AnalyzeRequestBody {
  limit?: number;
  articleIds?: string[];
  batchSize?: number;
}

/**
 * Hand-written body validation, matching `/api/scrape`. Zod is a dependency now,
 * but it earns its place validating *model* output — a three-field optional body
 * is clearer read as plain checks that name the offending field.
 */
function parseBody(value: unknown): AnalyzeRequestBody | { error: string } {
  if (value === null || value === undefined) {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "Body must be a JSON object." };
  }

  const body = value as Record<string, unknown>;
  const parsed: AnalyzeRequestBody = {};

  if (body.limit !== undefined) {
    const limit = body.limit;

    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
      return { error: "`limit` must be an integer of 1 or more." };
    }

    parsed.limit = limit;
  }

  if (body.articleIds !== undefined) {
    if (
      !Array.isArray(body.articleIds) ||
      body.articleIds.some((entry) => typeof entry !== "string" || !entry.trim())
    ) {
      return { error: "`articleIds` must be an array of non-empty strings." };
    }

    parsed.articleIds = body.articleIds as string[];
  }

  if (body.batchSize !== undefined) {
    const batchSize = body.batchSize;

    if (
      typeof batchSize !== "number" ||
      !Number.isInteger(batchSize) ||
      batchSize < 1 ||
      batchSize > MAX_ANALYSIS_BATCH_SIZE
    ) {
      return {
        error: `\`batchSize\` must be an integer between 1 and ${MAX_ANALYSIS_BATCH_SIZE}.`,
      };
    }

    parsed.batchSize = batchSize;
  }

  return parsed;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    // Rejected before any database read or model call (§15).
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown = null;

  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : null;
  } catch {
    return Response.json({ error: "Body must be valid JSON." }, { status: 400 });
  }

  const body = parseBody(rawBody);

  if ("error" in body) {
    return Response.json({ error: body.error }, { status: 400 });
  }

  try {
    const summary = await runAnalysis(body);

    // Nothing pending is a successful no-op, not an error — it is the expected
    // result of running twice, and of every cron tick that finds no new work.
    //
    // The §20 backfill is checked too: a run with nothing to analyze can still
    // have embedded a stack of older analyses, and reporting that as "no work"
    // would be wrong.
    if (summary.pending === 0 && summary.backfilled === 0) {
      return Response.json(
        {
          ...summary,
          message:
            summary.embeddingsPending > 0
              ? `No articles are pending analysis, but ${summary.embeddingsPending} analysis/analyses still have no embedding. Check the run logs for embedding failures.`
              : "No articles are pending analysis. Run POST /api/scrape first, or check that `article_analyses` rows already exist.",
        },
        { status: 200 },
      );
    }

    return Response.json(summary, { status: 200 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[analyze] analysis-failed — ${message}`);

    // The message names the failing step, never a credential (§21).
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

/**
 * §14 fixes AI analysis to POST. A browser hit lands here, so answer plainly
 * instead of leaving Next's bare 405.
 */
export function GET(): Response {
  return Response.json(
    {
      error:
        "Use POST with the x-SKEW-admin-secret header to start an analysis run (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "POST" } },
  );
}
