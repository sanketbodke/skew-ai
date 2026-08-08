import { createServiceClient } from "@/lib/supabase/server";
import type {
  OxylabsSchedule,
  OxylabsScheduleRun,
  OxylabsScheduleRunInsert,
} from "@/lib/supabase/types";

/**
 * Reads and writes for the two Oxylabs Scheduler tables (AGENTS.md §18).
 *
 * Every id here — `schedule_id`, `run_id`, `job_id` — is a **string**, matching
 * the TEXT columns in `supabase/schema.sql`. Oxylabs ids are 64-bit and exceed
 * `Number.MAX_SAFE_INTEGER`; storing them as numbers would corrupt them, which is
 * why they arrive from `lib/scraping/oxylabs-scheduler.ts` already parsed as
 * strings and are never converted.
 *
 * Server-only, like every module using the service-role client.
 */

/** Every stored schedule, newest first. */
export async function getSchedules(): Promise<OxylabsSchedule[]> {
  const { data, error } = await createServiceClient()
    .from("oxylabs_schedules")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`getSchedules failed: ${error.message}`);
  }

  return data ?? [];
}

/** Stores a newly created Oxylabs schedule against its source. */
export async function insertSchedule(row: {
  scheduleId: string;
  sourceId: string;
  cron: string;
}): Promise<void> {
  const { error } = await createServiceClient()
    .from("oxylabs_schedules")
    .insert({
      schedule_id: row.scheduleId,
      source_id: row.sourceId,
      cron: row.cron,
      active: true,
    });

  if (error) {
    throw new Error(
      `insertSchedule failed for source ${row.sourceId}: ${error.message}`,
    );
  }
}

/** Flips a stored schedule's active flag to match what Oxylabs was told. */
export async function setScheduleActive(
  scheduleId: string,
  active: boolean,
): Promise<void> {
  const { error } = await createServiceClient()
    .from("oxylabs_schedules")
    .update({ active })
    .eq("schedule_id", scheduleId);

  if (error) {
    throw new Error(
      `setScheduleActive failed for ${scheduleId}: ${error.message}`,
    );
  }
}

/**
 * Records every job Oxylabs reports for a schedule.
 *
 * An upsert, not an insert: `/runs` returns the full history on every call, so
 * the same job is seen again on every poll. The unique constraint is
 * `(schedule_id, run_id, job_id)` with `nulls not distinct` — without that, a
 * null `job_id` would never collide with itself and the same run would be
 * re-inserted forever.
 *
 * `result_status` is deliberately part of the update: a job seen as `pending` on
 * one pass and `done` on the next must end up `done`. `processed` is **not**
 * touched, so re-recording a job can never un-process it.
 */
export async function upsertScheduleRuns(
  rows: OxylabsScheduleRunInsert[],
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const { error } = await createServiceClient()
    .from("oxylabs_schedule_runs")
    .upsert(rows, {
      onConflict: "schedule_id,run_id,job_id",
      ignoreDuplicates: false,
    });

  if (error) {
    throw new Error(`upsertScheduleRuns failed: ${error.message}`);
  }
}

/** Job ids already turned into articles, so a re-run does not redo the work. */
export async function getProcessedJobIds(
  scheduleId: string,
): Promise<Set<string>> {
  const { data, error } = await createServiceClient()
    .from("oxylabs_schedule_runs")
    .select("job_id")
    // Own-table filters, so `.eq()` is safe — the §21 gotcha is about joins.
    .eq("schedule_id", scheduleId)
    .eq("processed", true);

  if (error) {
    throw new Error(
      `getProcessedJobIds failed for ${scheduleId}: ${error.message}`,
    );
  }

  const ids = new Set<string>();

  for (const row of data ?? []) {
    if (row.job_id) {
      ids.add(row.job_id);
    }
  }

  return ids;
}

/**
 * Marks one job's row processed.
 *
 * This is what makes reprocessing a no-op, which matters more than it looks:
 * Vercel documents cron delivery as best-effort and capable of invoking the same
 * scheduled run twice.
 */
export async function markJobProcessed(
  scheduleId: string,
  jobId: string,
): Promise<void> {
  const { error } = await createServiceClient()
    .from("oxylabs_schedule_runs")
    .update({ processed: true })
    .eq("schedule_id", scheduleId)
    .eq("job_id", jobId);

  if (error) {
    throw new Error(`markJobProcessed failed for job ${jobId}: ${error.message}`);
  }
}

/** Recent run rows for `GET /api/oxylabs/runs`. */
export async function getRecentRuns(limit: number): Promise<OxylabsScheduleRun[]> {
  const { data, error } = await createServiceClient()
    .from("oxylabs_schedule_runs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`getRecentRuns failed: ${error.message}`);
  }

  return data ?? [];
}
