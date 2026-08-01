import { createServiceClient } from "@/lib/supabase/server";
import type { Log, LogInsert } from "@/lib/supabase/types";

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

/** Most recent entries first. */
export async function getRecentLogs(
  limit: number = RECENT_LOGS_LIMIT,
): Promise<Log[]> {
  const { data, error } = await createServiceClient()
    .from("logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`getRecentLogs failed: ${error.message}`);
  }

  return data ?? [];
}
