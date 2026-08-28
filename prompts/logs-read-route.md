# GET /api/logs — pipeline log read route

## Goal

Add the `GET /api/logs` read route listed in AGENTS.md §14 but never implemented.
The durable log table (§7) and its query module already exist and are written to by
every pipeline run; nothing can read them back without opening the Supabase
dashboard. This route closes that gap and nothing more.

Scope is deliberately small: one thin route handler, one query-function extension,
no UI, no schema change.

## Skills read

- `AGENTS.md` (§7 tables, §14 API method rules, §15 admin secret, §21 security,
  §22 checks)
- `.agents/skills/supabase/SKILL.md` — query patterns and service-role usage
- Existing project patterns for Next route handlers (`app/api/**/route.ts`)

No new skill needed: this touches no Oxylabs, AI SDK, or Clerk surface.

## Existing code inspected

- `lib/supabase/queries/logs.ts` — `createLog`, `getRecentLogs(limit)`,
  `RECENT_LOGS_LIMIT = 50`. `getRecentLogs` has **no callers anywhere in the repo**
  (verified by grep), so its signature can change freely.
- `lib/api/admin-auth.ts` — `isAuthorized(request)`, constant-time header check.
- `app/api/oxylabs/runs/route.ts` — the closest existing sibling: admin-secret
  protected GET, `{ count, limit, runs }` body, a `POST` handler returning 405 with
  an `Allow` header. This route mirrors its shape.
- `app/api/sources/route.ts` — the unauthenticated GET, kept unauthenticated
  because it exposes only public homepage URLs. Logs are not that.
- `lib/supabase/types.ts` — `LogLevel` (`debug|info|warn|error`), `LogStage`
  (`scrape|analyze|schedule|cron`), `logs` Row type.
- `supabase/schema.sql:293` — `logs` table plus `logs_created_at_idx` on
  `created_at desc`, which already backs the ordering this route uses.

## Decisions and assumptions

1. **Admin-secret protected.** §15 scopes the secret to action routes, but log
   rows carry `message` and `context` from internal pipeline runs — failure
   detail, source ids, article ids. That is not public, so this follows
   `/api/oxylabs/runs` rather than `/api/sources`.
2. **GET only.** §14 lists it under read/status routes. A `POST` handler returns
   405 with an explanatory body, matching the runs route.
3. **Filters: `limit` and `stage`.** `limit` defaults to `RECENT_LOGS_LIMIT` (50)
   and is clamped to 1–200 — an unbounded limit on a table every run appends to is
   how a read route becomes a timeout. `stage` is optional and validated against
   the four known `LogStage` values.
4. **Invalid params are a 400, not a silent fallback.** A caller who typed
   `stage=scraping` should be told, not handed the unfiltered feed.
5. **`getRecentLogs` takes an options object.** `getRecentLogs({ limit, stage })`,
   replacing the positional `limit`. Safe — no existing callers. Stage filtering
   belongs in the query layer, not in JavaScript after the fetch; `stage` is a
   real column on `logs`, not a joined table, so the §21 joined-filter gotcha does
   not apply and `.eq('stage', …)` is correct.
6. **No schema change.** `logs_created_at_idx` already covers the ordering.
7. **No UI.** §1 lists "logs" as a build target and the pipeline already writes
   them; a logs page is a separate, larger task and is not in scope here.

## Files likely to change

- `app/api/logs/route.ts` — new. Route handler.
- `lib/supabase/queries/logs.ts` — `getRecentLogs` gains the options object and
  optional stage filter; export a `LOGS_LIMIT_MAX` constant for the clamp.
- No changes to `supabase/schema.sql`, `lib/supabase/types.ts`, or `.env.example`.

## Implementation requirements

`lib/supabase/queries/logs.ts`

- Add `export const LOGS_LIMIT_MAX = 200;`
- Change the signature to
  `getRecentLogs(options?: { limit?: number; stage?: LogStage }): Promise<Log[]>`
- Build the query with the service-role client, `select("*")`,
  `.order("created_at", { ascending: false })`, `.limit(limit)`, and
  `.eq("stage", stage)` only when a stage is given.
- Keep the existing throw-on-error behaviour and the explanatory comments'
  register.

`app/api/logs/route.ts`

- `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.
- `GET(request: Request)`:
  1. `isAuthorized(request)` → `401 { error: "Unauthorized" }` when false.
  2. Parse `new URL(request.url).searchParams`.
  3. `limit` — absent → default 50. Present but not a positive integer, or above
     `LOGS_LIMIT_MAX` → `400` naming the accepted range.
  4. `stage` — absent → no filter. Present but not one of the four `LogStage`
     values → `400` listing the valid stages.
  5. Call `getRecentLogs({ limit, stage })`.
  6. `200` with `{ status: "ok", count, limit, stage: stage ?? null, logs }`.
  7. `catch` → `console.error("[logs] read-failed — …")` and
     `500 { status: "failed", error: message }`, matching the sibling routes.
- `POST()` → `405` with an `Allow: GET` header and a body pointing at the GET
  form, mirroring `app/api/oxylabs/runs/route.ts`.
- Header name is exactly `x-SKEW-admin-secret`; do not accept the secret from the
  query string.

## Security requirements

- Service-role client stays server-side; the route file is server-only and no
  client component imports it.
- Secret compared only through `isAuthorized` (constant time, §15).
- Missing or wrong secret → `401`, no log rows in the body, no hint about the
  expected value.
- The secret must never appear in a URL, a log line, or the response body.
- `limit` clamped so an unbounded read cannot be requested.
- No new environment variable.

## Acceptance criteria

- `GET /api/logs` without the header → `401`.
- With a valid header → `200`, newest-first log rows, at most 50 by default.
- `?limit=5` → at most 5 rows; `?limit=0`, `?limit=abc`, `?limit=500` → `400`.
- `?stage=scrape` → only `scrape` rows; `?stage=bogus` → `400`.
- `POST /api/logs` → `405` with `Allow: GET`.
- `npm run typecheck`, `npm run lint`, and `npm run build` all pass.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (a new route is added, so the build check applies per §22)

## Manual test steps

Start the dev server and watch its terminal (§17):

```bash
npm run dev
```

Then, with `SKEW_ADMIN_SECRET` from `.env.local`:

```bash
# 1. No secret → 401
curl -i http://localhost:3000/api/logs

# 2. Default read → 200, newest first, up to 50 rows
curl -s -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  http://localhost:3000/api/logs | head -c 800

# 3. Limit
curl -s -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  "http://localhost:3000/api/logs?limit=5"

# 4. Stage filter
curl -s -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  "http://localhost:3000/api/logs?stage=scrape&limit=10"

# 5. Bad params → 400
curl -i -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  "http://localhost:3000/api/logs?limit=500"
curl -i -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  "http://localhost:3000/api/logs?stage=scraping"

# 6. Wrong method → 405
curl -i -X POST -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  http://localhost:3000/api/logs
```

If the `logs` table is empty, run a scrape first
(`POST /api/scrape` with the admin header) and repeat step 2 — the rows that run
writes are what this route reads back.
