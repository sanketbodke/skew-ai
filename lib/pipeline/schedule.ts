import "server-only";

import {
  DEFAULT_LIMIT_PER_SOURCE,
  RunLogger,
  scrapeSource,
} from "@/lib/pipeline/scrape";
import type {
  HomepageHtmlProvider,
  RejectionReason,
  ScheduleProcessSummary,
  ScheduleSyncEntry,
  ScheduleSyncSummary,
  SourceResult,
} from "@/lib/pipeline/types";
import {
  createSchedule,
  getJobResultHtml,
  getScheduleJobs,
  isScheduleActive,
  listScheduleIds,
  setScheduleState,
  SCHEDULE_CRON,
  type ScheduleJob,
} from "@/lib/scraping/oxylabs-scheduler";
import {
  getProcessedJobIds,
  getRecentRuns,
  getSchedules,
  insertSchedule,
  markJobProcessed,
  setScheduleActive,
  upsertScheduleRuns,
} from "@/lib/supabase/queries/oxylabs";
import { getActiveSources } from "@/lib/supabase/queries/sources";
import type { OxylabsSchedule, Source } from "@/lib/supabase/types";

/**
 * Oxylabs Scheduler orchestration (AGENTS.md §18).
 *
 * Two jobs live here and nothing else:
 *
 *   * `syncSchedules` — one hourly Oxylabs schedule per active source, plus the
 *     orphan cleanup §18 requires.
 *   * `processScheduledResults` — turn completed job HTML into articles.
 *
 * The second one deliberately contains **no** scraping logic. §9 says manual and
 * scheduled scraping "differ only in how they are triggered and where the
 * homepage HTML comes from", so this module supplies a `HomepageHtmlProvider`
 * backed by stored job HTML and hands it to the same `scrapeSource` that manual
 * scraping uses. Extraction, candidate filtering, dedupe, the URL existence
 * check, validation, cleanup, insertion, and logging are all inherited. If this
 * file ever grows a Cheerio import, something has been duplicated.
 */

/**
 * Completed jobs consumed per schedule per pass.
 *
 * A backlog is normal: Oxylabs runs hourly while the Vercel cron on a Hobby plan
 * fires daily, so a pass can meet ~24 unprocessed jobs per schedule. Processing
 * all of them in one invocation would exceed the function duration limit.
 *
 * Two per pass drains rather than accumulates — one job arrives per hour, two
 * clear per pass — and whatever is left over is **reported**, never marked done.
 * See `jobsRemaining` in the summary.
 */
export const MAX_JOBS_PER_SCHEDULE_PER_PASS = 2;

/** Rows returned by `GET /api/oxylabs/runs`. */
export const RECENT_RUNS_LIMIT = 50;

/**
 * The scheduled-mode provider: the HTML is whatever the Oxylabs job already
 * stored.
 *
 * `supportsRender: false` is load-bearing. `scrapeSource` retries a thin homepage
 * with `render: "html"` when it can, and this provider cannot — there is no live
 * fetch to re-issue, only a stored body. Claiming otherwise would make the
 * pipeline spend a retry that returns the identical HTML.
 */
function storedHomepageProvider(html: string): HomepageHtmlProvider {
  return {
    supportsRender: false,
    async getHomepageHtml() {
      return { html, rendered: false };
    },
  };
}

/**
 * Creates, deactivates, and reconciles Oxylabs schedules (§18).
 *
 * Idempotent by design: an active source that already has an active schedule is
 * skipped, not recreated. Running this twice must not double the bill.
 */
export async function syncSchedules(): Promise<ScheduleSyncSummary> {
  const logger = new RunLogger("schedule");
  const startedAt = Date.now();

  const [sources, schedules] = await Promise.all([
    getActiveSources(),
    getSchedules(),
  ]);

  logger.info(
    "sync-started",
    `${sources.length} active source(s), ${schedules.length} stored schedule(s)`,
  );

  const bySourceId = new Map<string, OxylabsSchedule>();

  for (const schedule of schedules) {
    bySourceId.set(schedule.source_id, schedule);
  }

  const activeSourceIds = new Set(sources.map((source) => source.id));
  const entries: ScheduleSyncEntry[] = [];

  // 1. Every active source needs one active schedule.
  for (const source of sources) {
    const existing = bySourceId.get(source.id);

    if (existing && existing.active) {
      entries.push({
        sourceId: source.id,
        sourceName: source.name,
        scheduleId: existing.schedule_id,
        action: "skipped",
        error: null,
      });
      continue;
    }

    try {
      if (existing) {
        // The row is there but switched off — reactivate rather than create a
        // second schedule for the same source.
        await setScheduleState(existing.schedule_id, true);
        await setScheduleActive(existing.schedule_id, true);
        logger.info(
          "schedule-reactivated",
          `${source.name}: ${existing.schedule_id}`,
        );
        entries.push({
          sourceId: source.id,
          sourceName: source.name,
          scheduleId: existing.schedule_id,
          action: "created",
          error: null,
        });
        continue;
      }

      const scheduleId = await createSchedule(source.listing_url);
      await insertSchedule({
        scheduleId,
        sourceId: source.id,
        cron: SCHEDULE_CRON,
      });

      logger.info(
        "schedule-created",
        `${source.name}: ${scheduleId} (${SCHEDULE_CRON})`,
      );

      entries.push({
        sourceId: source.id,
        sourceName: source.name,
        scheduleId,
        action: "created",
        error: null,
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "unknown error";
      logger.error("schedule-create-failed", `${source.name}: ${message}`);
      entries.push({
        sourceId: source.id,
        sourceName: source.name,
        scheduleId: null,
        action: "failed",
        error: message,
      });
    }
  }

  // 2. A source that was switched off still has a schedule burning requests
  //    every hour. §18 does not name this case, but it is the same waste the
  //    orphan rule exists to stop.
  for (const schedule of schedules) {
    if (activeSourceIds.has(schedule.source_id) || !schedule.active) {
      continue;
    }

    try {
      await setScheduleState(schedule.schedule_id, false);
      await setScheduleActive(schedule.schedule_id, false);
      logger.info(
        "schedule-deactivated",
        `source no longer active: ${schedule.schedule_id}`,
      );
      entries.push({
        sourceId: schedule.source_id,
        sourceName: "(inactive source)",
        scheduleId: schedule.schedule_id,
        action: "deactivated",
        error: null,
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "unknown error";
      logger.error("schedule-deactivate-failed", `${schedule.schedule_id}: ${message}`);
      entries.push({
        sourceId: schedule.source_id,
        sourceName: "(inactive source)",
        scheduleId: schedule.schedule_id,
        action: "failed",
        error: message,
      });
    }
  }

  // 3. §18's orphan rule. Rows deleted from `oxylabs_schedules` leave live
  //    schedules on Oxylabs that still run hourly and still bill. Read the stored
  //    ids fresh — step 1 may have added some.
  let orphansDeactivated = 0;

  try {
    const [remoteIds, storedNow] = await Promise.all([
      listScheduleIds(),
      getSchedules(),
    ]);
    const storedIds = new Set(storedNow.map((row) => row.schedule_id));

    for (const remoteId of remoteIds) {
      if (storedIds.has(remoteId)) {
        continue;
      }

      // `GET /v1/schedules` lists deactivated schedules too, so an orphan
      // switched off on a previous sync shows up here forever. Skip the ones
      // already dead — otherwise every sync spends a request re-killing them and
      // reports an `orphansDeactivated` that never returns to zero.
      if (!(await isScheduleActive(remoteId))) {
        continue;
      }

      await setScheduleState(remoteId, false);
      orphansDeactivated += 1;
      logger.warn(
        "orphan-deactivated",
        `Oxylabs schedule ${remoteId} has no row in oxylabs_schedules`,
      );
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    logger.error("orphan-check-failed", message);
  }

  const count = (action: ScheduleSyncEntry["action"]): number =>
    entries.filter((entry) => entry.action === action).length;

  const failed = count("failed");

  const summary: ScheduleSyncSummary = {
    // Every attempt failing is a failed sync; a partial failure is not. Same
    // rule the scrape and analysis summaries use.
    status: entries.length > 0 && failed === entries.length ? "failed" : "completed",
    activeSources: sources.length,
    created: count("created"),
    deactivated: count("deactivated"),
    orphansDeactivated,
    skipped: count("skipped"),
    failed,
    durationMs: Date.now() - startedAt,
    sources: entries,
  };

  console.info("[schedule] sync summary", summary);
  logger.info(
    "sync-complete",
    `${summary.created} created, ${summary.deactivated} deactivated, ${summary.orphansDeactivated} orphan(s) deactivated, ${summary.skipped} unchanged`,
    { summary },
  );

  return summary;
}

/** What one schedule contributed to a processing pass. */
interface ScheduleOutcome {
  results: SourceResult[];
  jobsProcessed: number;
  jobsRemaining: number;
  jobsFaulted: number;
}

/**
 * Records every job Oxylabs reports, then returns the ones worth processing.
 *
 * `faulted` jobs are marked processed immediately: they will never produce a
 * result, so leaving them pending would make the backlog immortal. `pending` jobs
 * are recorded and left alone — the upsert refreshes their status once they
 * finish.
 */
async function selectJobs(
  scheduleId: string,
  jobs: ScheduleJob[],
): Promise<{ ready: ScheduleJob[]; remaining: number; faulted: number }> {
  await upsertScheduleRuns(
    jobs.map((job) => ({
      schedule_id: scheduleId,
      run_id: job.runId,
      job_id: job.jobId,
      result_status: job.resultStatus,
    })),
  );

  const processed = await getProcessedJobIds(scheduleId);
  const faultedJobs = jobs.filter(
    (job) => job.resultStatus === "faulted" && !processed.has(job.jobId),
  );

  for (const job of faultedJobs) {
    await markJobProcessed(scheduleId, job.jobId);
  }

  const done = jobs
    .filter((job) => job.resultStatus === "done" && !processed.has(job.jobId))
    // Newest first. If the cap bites, the recent homepage is the one worth
    // having. Oxylabs' own `created_at` orders this, not our insert order.
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return {
    ready: done.slice(0, MAX_JOBS_PER_SCHEDULE_PER_PASS),
    remaining: Math.max(0, done.length - MAX_JOBS_PER_SCHEDULE_PER_PASS),
    faulted: faultedJobs.length,
  };
}

async function processSchedule(
  schedule: OxylabsSchedule,
  source: Source,
  limitPerSource: number,
  logger: RunLogger,
): Promise<ScheduleOutcome> {
  const outcome: ScheduleOutcome = {
    results: [],
    jobsProcessed: 0,
    jobsRemaining: 0,
    jobsFaulted: 0,
  };

  const jobs = await getScheduleJobs(schedule.schedule_id);
  const { ready, remaining, faulted } = await selectJobs(
    schedule.schedule_id,
    jobs,
  );

  outcome.jobsRemaining = remaining;
  outcome.jobsFaulted = faulted;

  logger.info(
    "schedule-jobs",
    `${source.name}: ${jobs.length} job(s) reported, ${ready.length} to process, ${remaining} left for the next pass, ${faulted} faulted`,
  );

  for (const job of ready) {
    const html = await getJobResultHtml(job.jobId);

    logger.info(
      "job-result-fetched",
      `${source.name}: job ${job.jobId}, ${html.length} bytes`,
    );

    // The same engine manual scraping runs (§9). Nothing about validation,
    // dedupe, or insertion is re-decided here.
    outcome.results.push(
      await scrapeSource(
        source,
        limitPerSource,
        storedHomepageProvider(html),
        logger,
      ),
    );

    await markJobProcessed(schedule.schedule_id, job.jobId);
    outcome.jobsProcessed += 1;
  }

  return outcome;
}

/**
 * Runs the §9 scrape-to-insert pipeline over completed Oxylabs job results (§18).
 *
 * A schedule that throws is recorded and skipped — §16's "the run continues"
 * rule, applied here for the same reason: one dead source should not cost the
 * others their articles.
 */
export async function processScheduledResults(
  options: { limitPerSource?: number } = {},
): Promise<ScheduleProcessSummary> {
  const logger = new RunLogger("schedule");
  const startedAt = Date.now();
  const limitPerSource = options.limitPerSource ?? DEFAULT_LIMIT_PER_SOURCE;

  const [sources, schedules] = await Promise.all([
    getActiveSources(),
    getSchedules(),
  ]);

  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const live = schedules.filter(
    (schedule) => schedule.active && sourceById.has(schedule.source_id),
  );

  logger.info(
    "process-started",
    `${live.length} active schedule(s), up to ${limitPerSource} article(s) per source`,
  );

  const results: SourceResult[] = [];
  let jobsProcessed = 0;
  let jobsRemaining = 0;
  let jobsFaulted = 0;

  for (const schedule of live) {
    // `live` is filtered on this map, so the lookup cannot miss.
    const source = sourceById.get(schedule.source_id) as Source;

    try {
      const outcome = await processSchedule(
        schedule,
        source,
        limitPerSource,
        logger,
      );

      results.push(...outcome.results);
      jobsProcessed += outcome.jobsProcessed;
      jobsRemaining += outcome.jobsRemaining;
      jobsFaulted += outcome.jobsFaulted;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "unknown error";
      logger.error("schedule-failed", `${source.name}: ${message}`);
      results.push({
        sourceId: source.id,
        sourceName: source.name,
        candidatesFound: 0,
        candidatesRejected: 0,
        duplicatesSkipped: 0,
        detailPagesScraped: 0,
        articlesInserted: 0,
        articlesRejected: 0,
        articlesFailed: 0,
        rejectionReasons: {},
        error: message,
      });
    }
  }

  const rejectionReasons: Partial<Record<RejectionReason, number>> = {};

  for (const result of results) {
    for (const [reason, count] of Object.entries(result.rejectionReasons)) {
      const key = reason as RejectionReason;
      rejectionReasons[key] = (rejectionReasons[key] ?? 0) + count;
    }
  }

  const total = (pick: (result: SourceResult) => number): number =>
    results.reduce((sum, result) => sum + pick(result), 0);

  const summary: ScheduleProcessSummary = {
    status:
      results.length > 0 && results.every((result) => result.error !== null)
        ? "failed"
        : "completed",
    sourcesChecked: live.length,
    candidatesFound: total((result) => result.candidatesFound),
    candidatesRejected: total((result) => result.candidatesRejected),
    duplicatesSkipped: total((result) => result.duplicatesSkipped),
    detailPagesScraped: total((result) => result.detailPagesScraped),
    articlesInserted: total((result) => result.articlesInserted),
    articlesRejected: total((result) => result.articlesRejected),
    articlesFailed: total((result) => result.articlesFailed),
    durationMs: Date.now() - startedAt,
    rejectionReasons,
    sources: results,
    schedulesChecked: live.length,
    jobsProcessed,
    jobsRemaining,
    jobsFaulted,
  };

  console.info("[schedule] process summary", summary);
  logger.info(
    "process-complete",
    `${summary.articlesInserted} article(s) inserted from ${summary.jobsProcessed} job(s); ${summary.jobsRemaining} job(s) left for the next pass`,
    { summary },
  );

  return summary;
}

/** Recent run rows, for `GET /api/oxylabs/runs`. */
export async function listRecentRuns(limit = RECENT_RUNS_LIMIT) {
  return getRecentRuns(limit);
}
