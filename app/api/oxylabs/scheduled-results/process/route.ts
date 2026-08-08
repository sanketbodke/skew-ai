import { isAuthorized } from "@/lib/api/admin-auth";
import { processScheduledResults } from "@/lib/pipeline/schedule";
import { MAX_LIMIT_PER_SOURCE } from "@/lib/pipeline/scrape";

/**
 * `POST /api/oxylabs/scheduled-results/process` — turn completed Oxylabs job HTML
 * into articles (AGENTS.md §14/§18).
 *
 * POST because it mutates: it inserts articles and marks jobs processed.
 *
 * §18 requires this manual route alongside the cron pipeline. The cron calls the
 * same `processScheduledResults`; this is the on-demand door to it, for testing
 * and for catching up without waiting for a tick.
 *
 * Thin by design (§5): the whole pipeline lives in `lib/pipeline/schedule.ts`,
 * which in turn delegates the actual scraping to the §9 engine in
 * `lib/pipeline/scrape.ts`.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Several detail-page fetches per source per job. Note that Vercel's Hobby plan
// caps function duration well below this; local `next dev` has no cap.
export const maxDuration = 300;

interface ProcessRequestBody {
  limitPerSource?: number;
}

/**
 * Hand-written body validation, matching `/api/scrape` and `/api/analyze`. Zod is
 * a dependency, but it earns its place validating *model* output — a one-field
 * optional body is clearer read as a plain check that names the offending field.
 */
function parseBody(value: unknown): ProcessRequestBody | { error: string } {
  if (value === null || value === undefined) {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "Body must be a JSON object." };
  }

  const body = value as Record<string, unknown>;

  if (body.limitPerSource === undefined) {
    return {};
  }

  const limit = body.limitPerSource;

  if (
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIMIT_PER_SOURCE
  ) {
    return {
      error: `\`limitPerSource\` must be an integer between 1 and ${MAX_LIMIT_PER_SOURCE}.`,
    };
  }

  return { limitPerSource: limit };
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    // Rejected before any Oxylabs call or database read (§15).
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
    const summary = await processScheduledResults(body);

    // No schedules is a configuration gap, not a failure — say so plainly rather
    // than returning an empty summary that looks like a working no-op.
    if (summary.schedulesChecked === 0) {
      return Response.json(
        {
          ...summary,
          message:
            "No active Oxylabs schedules. Run POST /api/oxylabs/schedules first to create one per active source.",
        },
        { status: 200 },
      );
    }

    return Response.json(summary, { status: 200 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[schedule] process-failed — ${message}`);

    // The message names the failing step, never a credential (§21).
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

/** §14 fixes processing to POST. A browser hit lands here, so answer plainly. */
export function GET(): Response {
  return Response.json(
    {
      error:
        "Use POST with the x-SKEW-admin-secret header to process scheduled results (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "POST" } },
  );
}
