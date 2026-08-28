import { createServiceClient } from "@/lib/supabase/server";
import type { Log, LogInsert, LogStage } from "@/lib/supabase/types";

/**
 * Pipeline log reads and writes (AGENTS.md §7).
 *
 * These are the durable record. They sit alongside the console output the
 * scrape and analysis runs print to the dev-server terminal (§9 run logging) —
 * the console is for watching a run, this table is for auditing past ones.
 *
 * Server-only, like every module that touches the service-role client.
 */

/** Default page size for `getRecentLogs`. */
export const RECENT_LOGS_LIMIT = 50;

/**
 * Ceiling a caller may raise the page size to.
 *
 * Every pipeline run appends to `logs`, so the table only grows. An unbounded
 * limit on a table like that is how a read route turns into a timeout.
 */
export const LOGS_LIMIT_MAX = 200;

/**
 * Appends one log entry.
 *
 * Logging must never take a pipeline run down with it, so a failed insert is
 * reported to the console and swallowed rather than thrown. Returns whether the
 * write landed, for callers that care.
 */
export async function createLog(entry: LogInsert): Promise<boolean> {
  const { error } = await createServiceClient().from("logs").insert(entry);

  if (error) {
    console.error(
      `createLog failed for ${entry.stage}/${entry.event}: ${error.message}`,
    );
    return false;
  }

  return true;
}

/**
 * Most recent entries first, optionally narrowed to one pipeline stage.
 *
 * `stage` is filtered in SQL rather than in JavaScript afterwards: it is a plain
 * column on `logs`, not a joined table, so the §21 joined-filter gotcha does not
 * apply and `.eq` is the right tool. Ordering is already backed by
 * `logs_created_at_idx`.
 */
export async function getRecentLogs(
  options: { limit?: number; stage?: LogStage } = {},
): Promise<Log[]> {
  const { limit = RECENT_LOGS_LIMIT, stage } = options;
  const queryLimit = Math.min(limit, LOGS_LIMIT_MAX);

  let query = createServiceClient()
    .from("logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(queryLimit);

  if (stage) {
    query = query.eq("stage", stage);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`getRecentLogs failed: ${error.message}`);
  }

  return data ?? [];
}
