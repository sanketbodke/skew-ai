import { isAuthorized } from "@/lib/api/admin-auth";
import { syncSchedules } from "@/lib/pipeline/schedule";
import { getSchedules } from "@/lib/supabase/queries/oxylabs";

/**
 * `POST /api/oxylabs/schedules` — sync Oxylabs schedules from the active sources.
 * `GET  /api/oxylabs/schedules` — read the stored schedule rows.
 *
 * The method split is fixed by AGENTS.md §14: POST starts or mutates work, GET is
 * read-only. Both require the §15 admin secret.
 *
 * Thin by design (§5): authorize, delegate, respond. The Oxylabs calls and the
 * SQL live in `lib/pipeline/schedule.ts` and `lib/supabase/queries/oxylabs.ts`.
 *
 * §18: creating Oxylabs schedules and configuring Vercel Cron are two independent
 * one-time setups. This route does the first only — it does not register a cron.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// One create call per active source, plus the orphan sweep. Comfortably short
// today, with headroom if the source list grows.
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    // Rejected before any Oxylabs call or database read (§15).
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await syncSchedules();
    return Response.json(summary, { status: 200 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[schedule] sync-failed — ${message}`);

    // The message names the failing step, never a credential (§21).
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const schedules = await getSchedules();

    return Response.json(
      { count: schedules.length, schedules },
      { status: 200 },
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[schedule] list-failed — ${message}`);
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}
