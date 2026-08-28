import { isAuthorized } from "@/lib/api/admin-auth";
import {
  getRecentLogs,
  LOGS_LIMIT_MAX,
  RECENT_LOGS_LIMIT,
} from "@/lib/supabase/queries/logs";
import type { LogStage } from "@/lib/supabase/types";

/**
 * `GET /api/logs` — the stored pipeline log entries (AGENTS.md §14).
 *
 * Every scrape, analysis, schedule, and cron run appends to `logs` (§7). The
 * console output in the dev-server terminal is for watching a run happen; this
 * route is for reading one back afterwards, in production too.
 *
 * Behind the §15 admin secret rather than open like `/api/sources`: log rows
 * carry `message` and `context` straight from internal pipeline failures, plus
 * source and article ids. That is operational detail, not public information.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The runtime twin of the `LogStage` type — a type alone cannot validate a query
 * string. The annotation makes the two drift-proof: adding a stage to the type
 * without adding it here is a compile error.
 */
const LOG_STAGES: readonly LogStage[] = [
  "scrape",
  "analyze",
  "schedule",
  "cron",
];

const isLogStage = (value: string): value is LogStage =>
  (LOG_STAGES as readonly string[]).includes(value);

/** A bad query param is answered plainly, not by silently serving something else. */
class BadRequestError extends Error {}

/**
 * Absent → the default page size. Present → a positive integer no larger than
 * the ceiling; anything else is a 400.
 */
function parseLimit(raw: string | null): number {
  if (raw === null) {
    return RECENT_LOGS_LIMIT;
  }

  const limit = Number(raw);

  if (!Number.isInteger(limit) || limit < 1 || limit > LOGS_LIMIT_MAX) {
    throw new BadRequestError(
      `limit must be an integer between 1 and ${LOGS_LIMIT_MAX}`,
    );
  }

  return limit;
}

/** Absent → no filter. Present → one of the four known stages, or a 400. */
function parseStage(raw: string | null): LogStage | undefined {
  if (raw === null) {
    return undefined;
  }

  if (!isLogStage(raw)) {
    throw new BadRequestError(`stage must be one of ${LOG_STAGES.join(", ")}`);
  }

  return raw;
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;

  let limit: number;
  let stage: LogStage | undefined;

  try {
    limit = parseLimit(params.get("limit"));
    stage = parseStage(params.get("stage"));
  } catch (cause) {
    if (cause instanceof BadRequestError) {
      return Response.json(
        { status: "failed", error: cause.message },
        { status: 400 },
      );
    }
    throw cause;
  }

  try {
    const logs = await getRecentLogs({ limit, stage });

    return Response.json(
      {
        status: "ok",
        count: logs.length,
        limit,
        stage: stage ?? null,
        logs,
      },
      { status: 200 },
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[logs] read-failed — ${message}`);

    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

/** §14 fixes this route to GET. Answer a POST plainly rather than with a bare 405. */
export function POST(): Response {
  return Response.json(
    {
      error:
        "GET /api/logs is read-only. Filter it with ?limit= and ?stage= instead (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "GET" } },
  );
}
