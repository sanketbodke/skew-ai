# Oxylabs Scheduler + Vercel Cron (AGENTS.md §18)

## Goal

Make scraping and analysis run automatically, with no manual step after setup:

1. **Oxylabs Scheduler** — one hourly schedule per active source homepage, created from the
   `sources` table, with orphan deactivation so deleted rows stop billing.
2. **Scheduled-result processing** — turn completed Oxylabs job HTML into articles by reusing the
   §9 scrape-to-insert pipeline verbatim.
3. **Cron pipeline** — a `CRON_SECRET`-protected route that processes scheduled results and then
   runs AI analysis, so new articles reach the site without anyone touching a terminal.

§18 requires all five parts delivered together: sync route, list route, manual process route, Vercel
Cron config, and the cron pipeline route.

---

## Skills read

- `.agents/skills/web-scraper-api/SKILL.md` — auth (`OXY_WSA_USERNAME` / `OXY_WSA_PASSWORD` via HTTP
  Basic), the `data.oxylabs.io` Push-Pull host vs the `realtime.oxylabs.io` host manual scraping
  uses, `source: "universal"` for arbitrary URLs, the `{results:[{content,status_code,url}]}` shape,
  and the error-code table. Note: the user's path `oxylabs-web-scraper` does not exist; the skill is
  `web-scraper-api` (AGENTS.md §3 names the old path).
- `.agents/skills/supabase/SKILL.md` — "verify against changelog and current docs", "verify your
  work", "recover from errors, don't loop", and the security checklist. Changelog fetched: no
  breaking changes affecting PostgREST upsert or RPC.

§18 also mandates fetching the live Scheduler docs rather than working from memory. Done — see the
API reference below, taken from `developers.oxylabs.io/products/web-scraper-api/features/scheduler.md`.

## Live API facts (verified, not remembered)

Confirmed against the account with its real credentials:

```
GET https://data.oxylabs.io/v1/schedules  →  200  {"schedules":[]}
```

Clean slate — no schedules exist yet, so the first sync creates all of them.

| Operation | Method + endpoint |
| --- | --- |
| Create schedule | `POST https://data.oxylabs.io/v1/schedules` |
| List schedule ids | `GET https://data.oxylabs.io/v1/schedules` |
| Runs + per-job status | `GET https://data.oxylabs.io/v1/schedules/{id}/runs` |
| Activate / deactivate | `PUT https://data.oxylabs.io/v1/schedules/{id}/state` |
| Fetch one job's result | `GET https://data.oxylabs.io/v1/queries/{job_id}/results` |

Create request — **all three fields are required**, `end_time` included:

```json
{
  "cron": "0 3 * * 1",
  "items": [{"source": "universal", "url": "https://ip.oxylabs.io"}],
  "end_time": "2032-12-21 12:34:45"
}
```

Create response:

```json
{"schedule_id": 4134906379157007223, "active": true, "items_count": 3,
 "cron": "0 3 * * 1", "end_time": "2032-12-21 12:34:45", "next_run_at": "2022-06-06 10:15:00"}
```

`/runs` response — the reason §18 forbids `/jobs`, which returns bare ids with no status:

```json
{"runs": [{"run_id": 25037485,
           "jobs": [{"id": 7300439540206948353, "create_status_code": 202,
                     "result_status": "done", "created_at": "2025-02-26 09:00:21",
                     "result_created_at": "2025-02-26 09:00:23"}],
           "success_rate": 1}]}
```

`result_status` values: `pending`, `done`, `faulted`. State change takes `{"active": false}` and
answers `202` with an empty body.

## Existing code inspected

| File | What matters |
| --- | --- |
| `lib/pipeline/scrape.ts` | **The seam already exists.** `scrapeSource(source, limit, provider, logger)` is exported and takes its homepage HTML from a `HomepageHtmlProvider`, with a comment saying §18 will pass "a provider backed by completed Oxylabs job results". `RunLogger` is exported and takes a stage string. No pipeline logic needs rewriting. |
| `lib/pipeline/types.ts` | `HomepageHtmlProvider` (with `supportsRender`), `SourceResult`, `ScrapeSummary`, `RejectionReason`. |
| `lib/scraping/oxylabs.ts` | Realtime client. Owns `readCredentials()` and the Basic-auth header construction — both needed by the Scheduler client, so one of them has to be shared rather than copied. |
| `lib/api/admin-auth.ts` | `isAuthorized` — constant-time compare with a length pre-check, documented as the shared §15 guard that "§18 adds more" routes to. |
| `supabase/schema.sql` | `oxylabs_schedules` and `oxylabs_schedule_runs` **already exist**, with `schedule_id`/`run_id`/`job_id` as TEXT for the precision reason below, a `unique nulls not distinct (schedule_id, run_id, job_id)` constraint, and `oxylabs_runs_schedule_idx (schedule_id, processed)`. |
| `lib/supabase/types.ts` | `OxylabsSchedule`, `OxylabsScheduleRun` Row/Insert types already defined. |
| `lib/pipeline/analyze.ts` | `runAnalysis(options)` — callable with no options, exactly what the cron route needs. |
| `next.config.ts`, `proxy.ts` | Rewrites are PostHog-only; Clerk middleware hydrates the session without gating. Neither interferes with `/api/cron/*`. |
| `sources` table (live) | 3 active: **NDTV**, **Times of India**, **Indian Express**. 5 inactive (BBC, Fox, NPR, Reuters, Guardian) — these must not get schedules. |

**No schema changes are required.** Nothing to run in the Supabase Dashboard for this task.

---

## Decisions and assumptions

### D1 — Vercel Hobby cannot run an hourly cron (user-approved workaround)

Vercel's docs are unambiguous:

> **Daily execution limit**: Cron jobs can only run once per day. Expressions like `0 * * * *`
> (per-hour) or `*/30 * * * *` (every 30 minutes) **will fail deployment** with the error:
> *Hobby accounts are limited to daily cron jobs.*

So §18's `15 * * * *` is not merely degraded on Hobby — it breaks the build.

**Decision (user-approved):** `vercel.json` gets a **daily** `15 3 * * *`, which deploys cleanly and
acts as a safety net, and the README documents a free **external hourly trigger** (cron-job.org or a
GitHub Actions `schedule`) that GETs `/api/cron/pipeline` with the `CRON_SECRET` bearer token.

The route code is identical either way — only the `vercel.json` expression differs. Moving to Pro
later is a one-line change to `15 * * * *` and deleting the external trigger. Record that in a
comment in `vercel.json` so the next reader knows why it says daily when §18 says hourly.

The Oxylabs schedules stay **hourly** (`0 * * * *`) regardless: that is Oxylabs' own scheduler and
Vercel's limits do not apply to it. Only the processing trigger is affected, which is why D5's
backlog draining matters.

### D2 — Big-integer precision: quote before parsing, and never on results

§18: Oxylabs ids exceed `Number.MAX_SAFE_INTEGER`, and `JSON.parse` silently corrupts them. Real
example: `7300439540206948353` parses to `7300439540206948000`.

**Decision:** one helper, `parseJsonPreservingBigIntIds(text)`, that rewrites any integer literal of
16+ digits into a quoted string **before** `JSON.parse`, then parses normally. This satisfies §18's
"read these IDs from the raw HTTP response text before any `JSON.parse` call" while keeping the
response structure — a bare regex sweep for ids would lose which job belongs to which run.

**It must never be applied to `/v1/queries/{id}/results`.** That response carries scraped HTML, and a
long digit run inside the page content could be rewritten, corrupting the article body. Results are
parsed with plain `JSON.parse`; only schedule and run metadata go through the helper. Put that
warning in the helper's doc comment, not just here.

Ids are stored and compared as strings end to end. Never `String(parsedNumber)` — precision is gone
by then.

### D3 — One schedule per source is what maps a job back to a source

`/runs` returns job ids and statuses but no URL, so nothing in the response says which source a job
scraped. §18's "one Oxylabs schedule per active source" is what makes the mapping possible: each
schedule carries exactly one `items` entry, so `schedule_id → source_id` through `oxylabs_schedules`
identifies every job under it.

This means a schedule must never be given a second item. If a source's `listing_url` changes, the fix
is deactivate-and-recreate, not edit — noted in code so nobody adds batching later and quietly breaks
attribution.

### D4 — `/runs`, never `/jobs`

§18 is explicit and the docs confirm it: `/jobs` returns a flat id array with no status, so there is
no way to avoid fetching results for a `pending` or `faulted` job. Only `/runs` carries
`result_status`. Filter to `result_status === "done"` before fetching any result.

### D5 — Draining a backlog without silent truncation

With a daily Vercel cron (D1) or after any outage, one pass can face ~24 unprocessed runs per
schedule. Processing all of them in one function invocation would blow the duration limit.

**Decision:** process unprocessed `done` runs **newest first**, capped at
`MAX_RUNS_PER_SCHEDULE_PER_PASS = 2`. Anything above the cap is **left unprocessed** — not marked
done — and the count of what remains is logged and returned in the summary. Since each hour adds one
run and each pass clears two, a backlog drains instead of growing.

Newest first is deliberate: if only some runs get processed, the recent homepage is the one worth
having. Ordering uses the Oxylabs `created_at` on each job, not our insert order, which is why runs
are sorted in JavaScript from the API response rather than by a database column.

`faulted` jobs are recorded with their status and marked `processed` — they will never yield a
result, so leaving them pending would make the backlog immortal. `pending` jobs are recorded and left
alone; the upsert refreshes `result_status` when they later complete.

### D6 — Scheduler processing reuses `scrapeSource` unchanged

§9 requires manual and scheduled scraping to "differ only in how they are triggered and where the
homepage HTML comes from". The provider seam already exists, so:

```ts
function scheduledHomepageProvider(html: string): HomepageHtmlProvider {
  return {
    // The HTML is whatever the Oxylabs job already stored; there is no
    // re-fetch, so the pipeline must not spend a render retry that cannot
    // change the answer.
    supportsRender: false,
    async getHomepageHtml() {
      return { html, rendered: false };
    },
  };
}
```

Zero duplication of extraction, filtering, dedupe, the **URL existence check**, validation, cleanup,
insertion, or logging. A `RunLogger("schedule")` supplies the §9 **run logging** with the right stage.

### D7 — Orphan deactivation, plus deactivating schedules for deactivated sources

§18's rule: after creating schedules, `GET /v1/schedules`, compare to the ids in `oxylabs_schedules`,
and `PUT /v1/schedules/{id}/state` `{"active": false}` on anything not in the DB. Those orphans still
run hourly and still bill.

Extending it by one case that §18 does not name but plainly intends: a source flipped to
`active = false` still has an active schedule row. Sync deactivates it on Oxylabs and sets
`active = false` on the row. The row is **kept**, not deleted, so it is not then treated as an orphan
on the next pass and so reactivating a source can reuse it.

Sync is idempotent: an active source that already has an active schedule is skipped, not recreated.

### D8 — `end_time` is required, so it is set far out

Oxylabs rejects a create without `end_time`. Use a fixed far-future constant (`2035-01-01 00:00:00`)
rather than a computed offset — a "now + 5 years" value would differ per call and make two schedule
creations for the same source look different for no reason.

### D9 — Cron auth is a different secret and a different header

§18: protect with `CRON_SECRET`, injected by Vercel, **not** `SKEW_ADMIN_SECRET`, and skip the check
in local development. Per Vercel's docs the value arrives as `Authorization: Bearer <CRON_SECRET>`.

New `lib/api/cron-auth.ts` rather than a branch inside `isAuthorized` — different secret, different
header, different threat model, and §15's guard is documented as owning the admin header. Constant
-time compare with a length pre-check, mirroring `isAuthorized`.

Local skip is gated on `process.env.NODE_ENV !== "production"` and **logs a warning when it skips**,
so an unprotected route can never look protected in a log.

### D10 — Step 2 runs even when step 1 fails

§18 rule 6: "If step one fails, step two must still run — there may be pre-existing unanalyzed
articles." So the cron route wraps processing in its own try/catch, records the failure in the
response, and calls `runAnalysis()` regardless. The route returns `200` with both step results when
either succeeded, and `500` only when both failed.

### D11 — Duplicate and missed invocations are already safe

Vercel warns cron delivery is best-effort and can fire the same run twice. The design absorbs it:
`processed` plus the `unique nulls not distinct (schedule_id, run_id, job_id)` constraint make
reprocessing a no-op, `articles.url` is unique, and analysis pending-detection is join-based. Nothing
here increments a counter or appends unconditionally. No distributed lock is warranted at this scale —
worst case two passes race and one loses the insert race, which `insertArticle` already reports as
`duplicate`.

---

## Files likely to change

**New**

- `lib/scraping/oxylabs-scheduler.ts` — Scheduler + Push-Pull client (create, list, runs, state,
  results) and the big-int-safe parse helper.
- `lib/supabase/queries/oxylabs.ts` — schedule and run row reads/writes.
- `lib/pipeline/schedule.ts` — `syncSchedules()` and `processScheduledResults()`.
- `lib/api/cron-auth.ts` — `isCronAuthorized`.
- `app/api/oxylabs/schedules/route.ts` — `POST` sync, `GET` list.
- `app/api/oxylabs/runs/route.ts` — `GET` stored run rows.
- `app/api/oxylabs/scheduled-results/process/route.ts` — `POST` manual process.
- `app/api/cron/pipeline/route.ts` — `GET`, cron-only.
- `vercel.json` — cron registration.

**Changed**

- `lib/scraping/oxylabs.ts` — export the shared credential/auth-header helper.
- `lib/pipeline/types.ts` — `ScheduleSyncSummary`, `ScheduleProcessSummary`, `CronPipelineSummary`.
- `README.md` — the two one-time setups and the external hourly trigger (D1).

**Not changed:** `supabase/schema.sql`, `lib/supabase/types.ts`, `lib/pipeline/scrape.ts`,
`lib/pipeline/analyze.ts`, and every UI file. If any of these need editing, stop and re-read — the
seams were built for this and needing to widen them means something is being duplicated.

---

## Implementation requirements

### 1. Scheduler client (`lib/scraping/oxylabs-scheduler.ts`)

- `import "server-only"`.
- Reuse the auth helper exported from `lib/scraping/oxylabs.ts`. Credentials never appear in a
  message, log line, or response body (§21).
- `parseJsonPreservingBigIntIds(text)` per D2, with the "never on results" warning in its comment.
- `createSchedule({ url, cron, endTime }): Promise<string>` — returns `schedule_id` as a string.
- `listScheduleIds(): Promise<string[]>`.
- `getScheduleRuns(scheduleId): Promise<ScheduleRun[]>` where each job carries
  `{ runId, jobId, resultStatus, createdAt }`, all ids as strings.
- `setScheduleState(scheduleId, active): Promise<void>` — `202` is success, empty body.
- `getJobResultHtml(jobId): Promise<string>` — plain `JSON.parse`, reads `results[0].content`,
  throws when absent or empty.
- Errors as a typed `OxylabsError`-style class with `status` and a `transient` flag, matching the
  Realtime client. Timeouts on every call.

### 2. Queries (`lib/supabase/queries/oxylabs.ts`)

`getSchedules()`, `getScheduleBySourceId()`, `insertSchedule()`, `setScheduleActive()`,
`upsertScheduleRuns(rows)` (on conflict `schedule_id,run_id,job_id`, updating `result_status`),
`getUnprocessedRuns(scheduleId)`, `markRunProcessed(...)`, and `getRecentRuns(limit)` for the list
route. Own-column filters only (§21). Throw on unexpected failure, matching the module's neighbours.

### 3. Pipeline (`lib/pipeline/schedule.ts`)

**`syncSchedules()`** — D7: create for active sources missing one, deactivate schedules whose source
went inactive, then list Oxylabs ids and deactivate orphans. Returns counts of created, deactivated,
orphansDeactivated, skipped, plus per-source detail and any errors.

**`processScheduledResults(options)`** — the §9 pipeline via D6:

1. Load active sources and their active schedule rows.
2. Per schedule: `getScheduleRuns`, upsert every job row, mark `faulted` processed.
3. Select unprocessed `done` jobs, newest first, cap at `MAX_RUNS_PER_SCHEDULE_PER_PASS` (D5).
4. Per selected job: `getJobResultHtml` → `scrapeSource(source, limitPerSource, provider, logger)` →
   `markRunProcessed`.
5. Aggregate into the §9 summary shape, and include `runsRemaining` so a capped pass is visible.

`limitPerSource` defaults to `DEFAULT_LIMIT_PER_SOURCE`. A source that throws is recorded and the run
continues (§16's rule, applied here too).

### 4. Routes

Methods are fixed by §14 and must not drift:

| Route | Method | Guard |
| --- | --- | --- |
| `/api/oxylabs/schedules` | `POST` sync | `x-SKEW-admin-secret` |
| `/api/oxylabs/schedules` | `GET` list | `x-SKEW-admin-secret` |
| `/api/oxylabs/runs` | `GET` | `x-SKEW-admin-secret` |
| `/api/oxylabs/scheduled-results/process` | `POST` | `x-SKEW-admin-secret` |
| `/api/cron/pipeline` | `GET` | `CRON_SECRET` only |

Thin handlers (§5): authorize, parse, delegate, respond. `runtime = "nodejs"`,
`dynamic = "force-dynamic"`, `maxDuration = 300` on the working routes. Each also answers the wrong
verb with a `405` naming the right one, matching `/api/analyze`.

The cron route: guard → `processScheduledResults()` in its own try/catch → `runAnalysis()`
unconditionally (D10) → combined summary. It is internal only; no browser path reaches it, and the
guard runs before any database read.

### 5. `vercel.json`

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [{ "path": "/api/cron/pipeline", "schedule": "15 3 * * *" }]
}
```

With a comment in the README (JSON cannot hold one) explaining D1: daily because Hobby rejects
hourly at deploy time, hourly comes from the external trigger, and Pro users should change this to
`15 * * * *` and drop the external trigger.

---

## Security requirements

- Oxylabs credentials read only in `lib/scraping/oxylabs.ts` / `oxylabs-scheduler.ts`, never
  interpolated into errors, logs, or responses (§21).
- Every action route requires `x-SKEW-admin-secret` (§15); never in a query string; `401` on missing
  or invalid.
- `/api/cron/pipeline` uses `CRON_SECRET` **only** — never the admin secret (§18) — compared in
  constant time. `CRON_SECRET` is not added to `.env.local` or `.env.example`.
- The dev-mode skip is gated on `NODE_ENV !== "production"` and logs a warning every time it fires.
- All new server modules start with `import "server-only"`. No Oxylabs or Supabase call from browser
  code; no new `NEXT_PUBLIC_*` variable.
- Job ids and schedule ids are treated as opaque strings, never echoed into a page.

## Acceptance criteria

1. `POST /api/oxylabs/schedules` creates exactly one hourly schedule per **active** source (3 today),
   stores each `schedule_id` with full precision, and is a no-op when re-run.
2. `GET /v1/schedules` on Oxylabs shows exactly those schedules; ids match `oxylabs_schedules` digit
   for digit.
3. Deleting a row and re-syncing deactivates the now-orphaned Oxylabs schedule.
4. Flipping a source to `active = false` and re-syncing deactivates its schedule.
5. `GET /api/oxylabs/schedules` and `GET /api/oxylabs/runs` return stored rows; both `401` without
   the admin header.
6. `POST /api/oxylabs/scheduled-results/process` turns completed job HTML into articles using the
   same validation, dedupe, and summary logging as manual scraping, and never stores a homepage as an
   article.
7. Re-running it immediately is a clean no-op — every run already `processed`.
8. `GET /api/cron/pipeline` processes results and then analyses, returns both summaries, and still
   runs analysis when processing fails.
9. `GET /api/cron/pipeline` with a wrong or missing bearer token is `401` in production mode.
10. A capped pass reports `runsRemaining > 0` rather than silently dropping work.
11. `npm run typecheck`, `npm run lint`, and `npm run build` all pass.

## Checks to run

```bash
npm run typecheck
npm run lint
npm run build      # new routes and server modules
```

Report the exact output (§22); do not claim a check passed without running it.

---

## Manual test steps

Watch the terminal running `npm run dev` throughout — scrape and analysis progress is logged there
(§17). Export the secret once:

```bash
export SKEW_ADMIN_SECRET=$(grep '^SKEW_ADMIN_SECRET=' .env.local | cut -d= -f2-)
```

### 1. Create the Oxylabs schedules (one-time)

```bash
curl -i -X POST http://localhost:6178/api/oxylabs/schedules \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"
```

Expect `created: 3` (NDTV, Times of India, Indian Express) and `orphansDeactivated: 0`.

Verify against Oxylabs directly, and confirm the ids were not corrupted:

```bash
curl -s -u "$OXY_WSA_USERNAME:$OXY_WSA_PASSWORD" https://data.oxylabs.io/v1/schedules
```

Every id must appear in `oxylabs_schedules.schedule_id` **exactly**, all digits — a mismatch in the
last 3–4 digits is the §18 precision bug.

### 2. Re-run — must be a no-op

```bash
curl -s -X POST http://localhost:6178/api/oxylabs/schedules \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" | jq '{created, deactivated, orphansDeactivated, skipped}'
```

Expect `created: 0`, `skipped: 3`.

### 3. Wait for the first Oxylabs run

Schedules fire at the top of the hour. After that, check what Oxylabs has:

```bash
curl -s -X GET http://localhost:6178/api/oxylabs/schedules \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" | jq
```

### 4. Process the results manually

```bash
curl -i -X POST http://localhost:6178/api/oxylabs/scheduled-results/process \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{}'
```

Expect the §9 summary — sources checked, candidates found and rejected, duplicates skipped, detail
pages scraped, articles inserted, rejection reasons by count — plus `runsProcessed` and
`runsRemaining`. Run it again immediately: everything already `processed`, so `runsProcessed: 0`.

```bash
curl -s -X GET http://localhost:6178/api/oxylabs/runs \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" | jq '.runs[:5]'
```

### 5. The full cron pipeline

In development the secret check is skipped, so a plain GET works:

```bash
curl -s http://localhost:6178/api/cron/pipeline | jq '{process: .process.status, analysis: .analysis.status, inserted: .process.articlesInserted, analyzed: .analysis.analyzed, backfilled: .analysis.backfilled}'
```

Both steps should report, and newly inserted articles should come out analyzed **and** embedded in
the same pass — check the home page.

### 6. Auth checks

```bash
curl -s -o /dev/null -w "no secret: %{http_code}\n" -X POST http://localhost:6178/api/oxylabs/schedules
curl -s -o /dev/null -w "wrong secret: %{http_code}\n" -X POST http://localhost:6178/api/oxylabs/schedules -H "x-SKEW-admin-secret: nope"
```

Both must be `401`.

### 7. Deploy setup (two independent one-time steps — neither triggers the other)

1. **Vercel Cron** — deploy with `vercel.json`, then set `CRON_SECRET` in Vercel → Settings →
   Environment Variables (Vercel injects it into cron requests automatically; do **not** put it in
   `.env.local`).
2. **External hourly trigger** (D1) — at cron-job.org or in a GitHub Actions `schedule`, GET
   `https://<your-domain>/api/cron/pipeline` every hour at :15 with header
   `Authorization: Bearer <CRON_SECRET>`.

Verify production auth once deployed:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<your-domain>/api/cron/pipeline           # 401
curl -s -o /dev/null -w "%{http_code}\n" https://<your-domain>/api/cron/pipeline \
  -H "Authorization: Bearer $CRON_SECRET"                                                  # 200
```
