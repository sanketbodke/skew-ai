import { isAuthorized } from "@/lib/api/admin-auth";
import { listRecentRuns, RECENT_RUNS_LIMIT } from "@/lib/pipeline/schedule";

/**
 * `GET /api/oxylabs/runs` — the stored Oxylabs run/job rows (AGENTS.md §14/§18).
 *
 * Read-only, so GET, and still behind the §15 admin secret: run history exposes
 * which sources are scraped and when, which is not public information.
 *
 * These are the rows `processScheduledResults` recorded, not a live Oxylabs call.
 * `processed` is the useful column — it is what stops one completed run being
 * turned into articles twice.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const runs = await listRecentRuns();

    return Response.json(
      { count: runs.length, limit: RECENT_RUNS_LIMIT, runs },
      { status: 200 },
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[schedule] runs-list-failed — ${message}`);
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

/** §14 fixes this route to GET. Answer a POST plainly rather than with a bare 405. */
export function POST(): Response {
  return Response.json(
    {
      error:
        "GET /api/oxylabs/runs is read-only. To process stored results use POST /api/oxylabs/scheduled-results/process (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "GET" } },
  );
}
