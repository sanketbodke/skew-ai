import "server-only";

import { OxylabsError, oxylabsAuthHeader } from "@/lib/scraping/oxylabs";

/**
 * Oxylabs Scheduler + Push-Pull client (AGENTS.md §18).
 *
 * Separate from `lib/scraping/oxylabs.ts` because it talks to a different host
 * for a different job. Manual scraping is synchronous and uses the **Realtime**
 * endpoint (`realtime.oxylabs.io`); the Scheduler creates jobs that run later and
 * stores their results, which is Push-Pull territory (`data.oxylabs.io`). The two
 * share credentials — via `oxylabsAuthHeader` — and nothing else.
 *
 * Every endpoint and field name here was verified against the live documentation
 * at developers.oxylabs.io/products/web-scraper-api/features/scheduler, as §18
 * requires. Do not adjust a path or a field from memory.
 *
 * Credentials are never interpolated into an error message, a log line, or a
 * response body (§21).
 */

const SCHEDULER_BASE_URL = "https://data.oxylabs.io/v1/schedules";
const QUERIES_BASE_URL = "https://data.oxylabs.io/v1/queries";

/** Metadata calls are small; a slow one is a broken one. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Result bodies carry a full homepage, so they get the same leash as a plain
 * Realtime fetch rather than the short metadata one.
 */
const RESULT_TIMEOUT_MS = 90_000;

/** §18: schedules run hourly, at the top of the hour. */
export const SCHEDULE_CRON = "0 * * * *";

/**
 * Oxylabs rejects a create without `end_time`, so one has to be supplied.
 *
 * A fixed constant rather than "now + 5 years": a computed offset would differ on
 * every call, making two schedules created a minute apart look meaningfully
 * different when they are not.
 */
export const SCHEDULE_END_TIME = "2035-01-01 00:00:00";

/** Oxylabs job execution status, straight from `/runs`. */
export type JobResultStatus = "pending" | "done" | "faulted";

/** One job inside one run. All ids are strings — see `parseJsonPreservingBigIntIds`. */
export interface ScheduleJob {
  runId: string;
  jobId: string;
  resultStatus: JobResultStatus | string;
  /** Oxylabs' own timestamp, used to order a backlog newest-first. */
  createdAt: string | null;
}

/**
 * Parses an Oxylabs metadata response without destroying its ids.
 *
 * §18: `schedule_id` and job `id` are 64-bit integers well beyond
 * `Number.MAX_SAFE_INTEGER`, and `JSON.parse` silently rounds them —
 * `7300439540206948353` becomes `7300439540206948000`, an id Oxylabs will not
 * recognise. Recovering the digits afterwards is impossible; the information is
 * gone at parse time.
 *
 * So every integer literal of 16 or more digits is quoted **in the raw text**
 * before parsing. That keeps §18's "read these IDs from the raw HTTP response
 * text before any `JSON.parse` call" while preserving the response's structure,
 * which a bare regex sweep for ids would lose — and structure is what says which
 * job belongs to which run.
 *
 * ⚠️ NEVER call this on a job **results** response. Those carry scraped HTML, and
 * a 16-digit run inside an article body would be rewritten into a quoted string,
 * corrupting the page content. `getJobResultHtml` uses plain `JSON.parse` for
 * exactly this reason. This function is for schedule and run metadata only.
 */
export function parseJsonPreservingBigIntIds(text: string): unknown {
  // Matches an integer literal in value position (after `:` or `[` or `,`) with
  // 16+ digits, and wraps it in quotes. 16 is the first digit count that can
  // exceed MAX_SAFE_INTEGER (9007199254740991), so nothing smaller is at risk.
  const quoted = text.replace(
    /([:[,]\s*)(\d{16,})(?=\s*[,\]}])/g,
    '$1"$2"',
  );

  return JSON.parse(quoted);
}

function readString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") {
    return value;
  }

  // A short id that stayed a number is still a valid id — only the long ones
  // needed rescuing. Integers are safe to stringify here by construction.
  if (typeof value === "number" && Number.isSafeInteger(value)) {
    return String(value);
  }

  return null;
}

/** Shared request plumbing: auth, timeout, and consistent error shaping. */
async function request(
  url: string,
  init: { method: string; body?: unknown; timeoutMs?: number },
): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = {
    Authorization: oxylabsAuthHeader(),
  };

  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;

  try {
    response = await fetch(url, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(init.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "unknown error";
    throw new OxylabsError(
      `Scheduler request failed (${init.method} ${url}): ${detail}`,
      null,
      true,
    );
  }

  const text = await response.text();

  if (!response.ok) {
    // The body can name the problem (a bad cron expression, an unknown id), so
    // it is worth surfacing — it never contains our credentials.
    throw new OxylabsError(
      `Oxylabs rejected ${init.method} ${url} with ${response.status}: ${text.slice(0, 300)}`,
      response.status,
      response.status === 429 || response.status >= 500,
    );
  }

  return { status: response.status, text };
}

/**
 * Creates one hourly schedule for one source homepage.
 *
 * Exactly one `items` entry, always. §18 fixes one schedule per source, and that
 * one-to-one mapping is the only thing that says which source a completed job
 * belongs to — `/runs` reports job ids and statuses but never a URL. Batching two
 * sources into one schedule would silently destroy that attribution.
 */
export async function createSchedule(url: string): Promise<string> {
  const { text } = await request(SCHEDULER_BASE_URL, {
    method: "POST",
    body: {
      cron: SCHEDULE_CRON,
      items: [{ source: "universal", url }],
      end_time: SCHEDULE_END_TIME,
    },
  });

  const body = parseJsonPreservingBigIntIds(text) as { schedule_id?: unknown };
  const scheduleId = readString(body.schedule_id);

  if (!scheduleId) {
    throw new OxylabsError(
      `Oxylabs created a schedule for ${url} but returned no usable schedule_id`,
    );
  }

  return scheduleId;
}

/** Every schedule id on the account — §18's orphan check reads this. */
export async function listScheduleIds(): Promise<string[]> {
  const { text } = await request(SCHEDULER_BASE_URL, { method: "GET" });
  const body = parseJsonPreservingBigIntIds(text) as { schedules?: unknown };

  if (!Array.isArray(body.schedules)) {
    return [];
  }

  return body.schedules
    .map(readString)
    .filter((id): id is string => id !== null);
}

/**
 * Every job of every run for one schedule, flattened.
 *
 * §18 is explicit that this is the endpoint to use, never `/schedules/{id}/jobs`:
 * that one returns a flat array of ids with no status, so there would be no way
 * to avoid fetching results for a job that is still `pending` or has `faulted`.
 */
export async function getScheduleJobs(
  scheduleId: string,
): Promise<ScheduleJob[]> {
  const { text } = await request(`${SCHEDULER_BASE_URL}/${scheduleId}/runs`, {
    method: "GET",
  });

  const body = parseJsonPreservingBigIntIds(text) as { runs?: unknown };

  if (!Array.isArray(body.runs)) {
    return [];
  }

  const jobs: ScheduleJob[] = [];

  for (const run of body.runs) {
    if (typeof run !== "object" || run === null) {
      continue;
    }

    const { run_id: rawRunId, jobs: rawJobs } = run as {
      run_id?: unknown;
      jobs?: unknown;
    };

    const runId = readString(rawRunId);

    if (!runId || !Array.isArray(rawJobs)) {
      continue;
    }

    for (const job of rawJobs) {
      if (typeof job !== "object" || job === null) {
        continue;
      }

      const {
        id: rawJobId,
        result_status: resultStatus,
        created_at: createdAt,
      } = job as {
        id?: unknown;
        result_status?: unknown;
        created_at?: unknown;
      };

      const jobId = readString(rawJobId);

      if (!jobId) {
        continue;
      }

      jobs.push({
        runId,
        jobId,
        resultStatus:
          typeof resultStatus === "string" ? resultStatus : "pending",
        createdAt: typeof createdAt === "string" ? createdAt : null,
      });
    }
  }

  return jobs;
}

/**
 * Whether one schedule is currently active on Oxylabs.
 *
 * Needed because `GET /v1/schedules` lists **every** schedule on the account,
 * active or not — verified against the live API. Without this check the orphan
 * sweep would re-deactivate the same already-dead schedule on every sync,
 * spending a request each time and reporting a permanently non-zero
 * `orphansDeactivated`. A count that always reads 1 is a count nobody reads.
 */
export async function isScheduleActive(scheduleId: string): Promise<boolean> {
  const { text } = await request(`${SCHEDULER_BASE_URL}/${scheduleId}`, {
    method: "GET",
  });

  const body = parseJsonPreservingBigIntIds(text) as { active?: unknown };

  // Unknown shape means "assume live" — deactivating an already-dead schedule is
  // harmless, whereas skipping a live one would leave it billing hourly.
  return body.active !== false;
}

/** Activates or deactivates a schedule. Oxylabs answers 202 with an empty body. */
export async function setScheduleState(
  scheduleId: string,
  active: boolean,
): Promise<void> {
  await request(`${SCHEDULER_BASE_URL}/${scheduleId}/state`, {
    method: "PUT",
    body: { active },
  });
}

/**
 * Fetches one completed job's stored HTML.
 *
 * Plain `JSON.parse`, **not** `parseJsonPreservingBigIntIds` — see that
 * function's warning. The body here is a scraped homepage, and rewriting digit
 * runs inside it would corrupt the very content the pipeline is about to parse.
 * There are no ids in this response that need rescuing.
 */
export async function getJobResultHtml(jobId: string): Promise<string> {
  const { text } = await request(`${QUERIES_BASE_URL}/${jobId}/results`, {
    method: "GET",
    timeoutMs: RESULT_TIMEOUT_MS,
  });

  let body: unknown;

  try {
    body = JSON.parse(text);
  } catch {
    throw new OxylabsError(`Oxylabs returned a non-JSON result for job ${jobId}`);
  }

  const results =
    typeof body === "object" && body !== null && "results" in body
      ? (body as { results: unknown }).results
      : null;

  if (!Array.isArray(results) || results.length === 0) {
    throw new OxylabsError(`Oxylabs stored no result for job ${jobId}`);
  }

  const [result] = results as { content?: unknown; status_code?: unknown }[];
  const statusCode =
    typeof result.status_code === "number" ? result.status_code : 200;

  if (statusCode >= 400) {
    throw new OxylabsError(
      `Scheduled job ${jobId} captured HTTP ${statusCode}`,
      statusCode,
    );
  }

  if (typeof result.content !== "string" || result.content.trim() === "") {
    throw new OxylabsError(`Scheduled job ${jobId} stored empty content`);
  }

  return result.content;
}
