# AI Article Analysis Pipeline (§19)

## Implementation outcome — provider changed after approval

This prompt was approved specifying the OpenAI provider and `gpt-4.1-mini`
(AGENTS.md §6). **The shipped code uses Groq and `openai/gpt-oss-120b` instead.**
Recorded here so the prompt does not contradict the code it produced.

Why, in the order it was discovered:

1. **OpenAI** returned `insufficient_quota` on every generation call — the
   account has no credit. Confirmed with a minimal direct API call, so it was not
   the request shape or the model id.
2. **xAI / Grok** (`grok-4-fast-non-reasoning`) was tried next on instruction.
   The key authenticated, but a new xAI team starts with zero credits; the API is
   not free.
3. **Groq** was tried next on instruction, initially with
   `llama-3.3-70b-versatile`. That model rejects `response_format: json_schema`,
   which the structured-output call depends on — *despite* the AI SDK capability
   table marking it as supporting object generation (that column covers
   tool/JSON-mode, not native schema).
4. Each remaining candidate was then tested with a real `json_schema` request
   rather than trusting the table. Only `openai/gpt-oss-120b` honoured it.

Everything else in this prompt shipped as written. `OPENAI_API_KEY` is still
required and is **not** replaced: §20 embeddings need `text-embedding-3-small`,
which Groq does not host.

Two deltas from the acceptance criteria, both verified:

- **Result:** 37/37 articles analyzed, 0 failed. All integrity checks pass.
- **Timing:** the full run took ~10.6 minutes (~18s/article) against Groq's
  free-tier rate limits, versus ~2.4s/article unthrottled. The route's
  `maxDuration = 300` is therefore **not enough for a full backfill on Vercel** —
  relevant to §18's cron pipeline, which calls this same engine.

## Goal

Implement the AI article analysis pipeline described in AGENTS.md §19. Given
articles already scraped and stored in Supabase, detect articles that are
**pending analysis**, run each through an AI model to produce a neutral summary,
sentiment, and AI-estimated political framing, validate the output with Zod, and
save it append-only to `article_analyses`. Expose the run via
`POST /api/analyze`, protected by the admin secret. Analyzed articles then
surface on the home feed and detail page (both already wired to the `analysis`
relation).

**In scope:** §19 only.

**Out of scope (do not build here):**

- §20 pgvector / embeddings — explicitly "after AI analysis is working". No
  `embedding` column, no `text-embedding-3-small`, no Related Articles.
- §18 Oxylabs Scheduler and `/api/cron/pipeline`. The cron route will later call
  this same analysis layer, so the core logic must be reusable, but building the
  cron/scheduler is separate work.

## Skills read

- `.agents/skills/supabase/SKILL.md` — service-role client for server writes,
  RLS/security checklist, "never trust memory, verify against docs", the joined-
  table filter gotcha (§21), verify work after implementing.
- `.agents/skills/ai-sdk/SKILL.md` — **never write AI SDK code from memory**;
  read the version-matched bundled docs in `node_modules/ai/docs/` and
  `node_modules/@ai-sdk/openai/docs/` after install; use the SDK's structured,
  schema-validated output API; run the type checker after changes.

## Deltas from the reference draft

This prompt follows the reference draft's scope, module layout, and naming.
Where it differs, it is because the draft describes a repo state that does not
hold, or because the bundled docs contradict it. Each was verified before
writing.

**Corrected — five claims about the repo:**

- **`lib/api/admin-auth.ts` does not exist.** `isAuthorized` currently lives
  inline in `app/api/scrape/route.ts:40`. It cannot be "reused verbatim" — this
  task **extracts** it to `lib/api/admin-auth.ts` (the draft's filename) and
  updates the scrape route to import it. Behaviour unchanged: same constant-time
  `timingSafeEqual` comparison, same length pre-check.
- **The label types are `SentimentLabel` and `BiasLabel`**, not
  `SentimentLabelValue` / `BiasLabelValue` (`lib/supabase/types.ts:23-26`). The
  draft's conclusion still holds: they exist and match, so no type change.
- **`lib/supabase/queries/articles.ts` has no `chunk()` helper and no
  `firstOf`/`shape` normalization.** Chunking is inline in `articleUrlsExist`
  against `MAX_URLS_PER_IN_QUERY = 15`; relation normalization is
  `requireEmbedded` in `lib/supabase/mappers.ts:80`. The `!inner`-over-joined-
  column-filter point is correct and is followed.
- **`article_analyses.bias_score` is `real`, not `numeric(4,3)`**
  (`supabase/schema.sql:67`). Rounding to 3 decimals is still done — it keeps
  the stored value tidy — but it is a formatting choice, not a constraint.
- **`.env.example` already contains `OPENAI_API_KEY` and
  `ANALYSIS_BATCH_SIZE`**, both correctly marked server-only. There is nothing
  to add; the only edit is dropping the "not yet wired up" note from the OpenAI
  block. The §21 table already lists both, so it stays in sync untouched.

**Corrected — one API claim:**

- **`generateObject` is deprecated in the installed SDK.** `node_modules/ai` is
  `7.0.48`; `node_modules/ai/docs/08-migration-guides/24-migration-guide-6-0.mdx:152`
  deprecates `generateObject`/`streamObject`. The current structured-output API
  is `generateText({ output: Output.object({ schema }) })`, returning `{ output }`
  (`node_modules/ai/docs/03-ai-sdk-core/10-generating-structured-data.mdx`).
  Schema-validation failures reject with `NoObjectGeneratedError`. This follows
  the draft's own instruction — read the bundled docs, do not write from memory.
  Everything else about decision 4 is unchanged: the schema forces the shape, and
  a second explicit `safeParse` is still the §19 validation gate.

**One open choice, flagged rather than decided silently:**

- **Model default is `gpt-4.1-mini`, not `gpt-4o-mini`.** `gpt-4.1-mini` was the
  answer given when this was asked earlier in the session, and it is the newer
  generation at the same tier. Both are confirmed available on the configured key
  (verified by listing `GET https://api.openai.com/v1/models`), so `gpt-4o-mini`
  is a one-constant change if preferred. Say so and it will be swapped.

**One item deliberately not carried over:** the draft is silent on articles that
have an `article_analyses` row but a null `analyzed_at`. That state is
unreachable through the pending query and self-repairs on the next run, so no
repair path is built. AGENTS.md: do not overbuild.

## Existing code inspected

- `supabase/schema.sql` — `article_analyses` already fully defined with every
  §19 column and DB checks: `sentiment_score`/`bias_score` in [-1,1],
  `confidence` in [0,1], label CHECK constraints, and the
  `article_analyses_percentages_sum` constraint enforcing
  `left + center + right = 100`. **No schema change required**, so there is no
  ALTER to run in the Dashboard before testing.
- `lib/supabase/types.ts` — `ArticleAnalysis`, `ArticleAnalysisInsert`,
  `SentimentLabel`, `BiasLabel` already present and matching. `LogStage` already
  includes `"analyze"`. No type change required.
- `lib/supabase/queries/articles.ts` — service-role query pattern,
  `overrideTypes` for hand-written embed shapes, `MAX_URLS_PER_IN_QUERY = 15`
  chunking, `!inner` embeds instead of joined-column filters (§21 gotcha),
  `insertArticle`'s `23505` duplicate handling.
- `lib/supabase/mappers.ts` — `requireEmbedded` for to-one relation unwrapping.
- `lib/supabase/queries/logs.ts` — `createLog()` never throws; returns a boolean.
- `lib/pipeline/scrape.ts` + `lib/pipeline/types.ts` — the established pipeline
  shape: typed result/summary objects, neat `console.info` progress logging, a
  final summary object, and a `logs` row at the end. Mirror this style.
- `app/api/scrape/route.ts` — thin handler template (auth → parse body → call
  pipeline → return summary; `force-dynamic`, `maxDuration = 300`), and the
  `isAuthorized` helper this task extracts.
- `lib/supabase/server.ts` — `createServiceClient()` (server-only).
- `lib/news/types.ts`, `components/analysis/ai-summary-card.tsx`,
  `lib/format.ts` — the summary is stored as **one text field**;
  `splitIntoBlocks` splits it on blank lines and the card renders multiple blocks
  as bullets, a single block as a paragraph.
- Live database state: 37 rows in `articles`, 0 in `article_analyses`, 0 with
  `analyzed_at` set — so every article is currently pending.

## Decisions / assumptions

1. **Provider:** OpenAI via the Vercel AI SDK, per AGENTS.md §6/§21 (mandatory —
   `OPENAI_API_KEY`, `@ai-sdk/openai`). Not Claude, despite general defaults —
   the project rules override.
2. **Model:** default `gpt-4.1-mini` (see the delta above), in one centralized
   constant, saved to `article_analyses.model`. No new env var — a constant is
   enough, and it keeps `.env.example` and the §21 table untouched.
3. **Packages are already installed** (needed to read the version-matched docs
   before writing this prompt): `ai@7.0.48`, `@ai-sdk/openai@4.0.27`, and `zod`
   promoted from transitive to a direct dependency at `4.4.3`. All pinned,
   lockfile committed (skill guidance).
4. **Structured output:** `generateText` + `Output.object({ schema })` so the
   model is forced into the shape and the SDK validates it. Then a second
   explicit Zod `safeParse` as the §19 validation gate (percentages sum to 100
   within tolerance, label ∈ enum, ranges valid).
5. **Pending detection (§19.1):** LEFT JOIN semantics — an article is pending
   when **no `article_analyses` row exists** for it. Never `analyzed_at IS NULL`
   alone. Implemented as `.select("…, article_analyses(id)")` **and filtered in
   JS** to rows whose `article_analyses` is empty — that JS filter is the gate,
   exactly as the draft specifies. A server-side `.is("article_analyses", null)`
   is added in front of it purely as an optimization so a backfill does not page
   the whole table; this is *not* the §21 gotcha (that is about
   `.eq('foreignTable.column', …)`), and it was verified against this project's
   live database: `?…&article_analyses=not.is.null` returns `[]` while
   `?…&article_analyses=is.null` returns rows, so it genuinely filters. If a
   future PostgREST change ever ignores it, the JS filter still holds and the
   cost is extra reads, never a duplicate analysis.
6. **`bias_score` is derived, never modeled:** compute
   `(right_percentage − left_percentage) / 100` in code, rounded to 3 decimals.
   The model returns only the three percentages + label.
7. **Percentages normalization:** the model may return percentages summing to 99
   or 101. Normalize to integers summing to exactly 100 (largest-remainder
   rounding) before saving, so the DB `= 100` CHECK never rejects a valid
   analysis. A raw sum more than 2 away from 100 is treated as invalid output and
   retried rather than force-fitted — that gap means the model was not doing the
   task.
8. **Retry policy (§19):** on invalid output, retry once; if still invalid, count
   the article as `failed` and save nothing (no `analyzed_at`, no partial row).
9. **Default behavior:** process **all** pending valid articles, in batches
   (`ANALYSIS_BATCH_SIZE`, default 5), looping until none remain. Respect an
   optional request `limit` and/or explicit `articleIds`. Do not cap at 10.
10. **`analyzed_at`:** set only after the analysis row is successfully saved.
    Ordering matters and there is no cross-statement transaction: insert first,
    then update. If the update fails, the article has an analysis row but stays
    off the site and is not re-analyzed, and the next run is harmless. The
    reverse order would risk a visible article with no analysis.
11. **Article text is truncated to 12,000 characters** before the prompt. A long
    feature costs tokens without changing a framing judgement. Log when it happens.
12. **Sequential within a batch, batches back to back.** Matches
    `runManualScrape`'s readable terminal output, stays clear of rate limits on a
    37-article backfill, and keeps the per-article log line meaningful.

## Files likely to change / add

**New**

| File | Purpose |
| --- | --- |
| `lib/ai/schema.ts` | Zod schema + inferred type for the AI analysis output; normalization and the derived `bias_score`. No I/O. |
| `lib/ai/analyze-article.ts` | Server-only. Builds the prompt from an article, calls `generateText` + `Output.object` with the schema + model, returns a validated result or a typed failure. Carries the §19 framing rules in the system prompt. |
| `lib/pipeline/analyze.ts` | Orchestrator. Exported `runAnalysis(options)`, reusable by the future §18 cron route. |
| `lib/api/admin-auth.ts` | Shared constant-time `x-SKEW-admin-secret` guard (§15), extracted from the scrape route. |
| `app/api/analyze/route.ts` | Thin `POST` handler. |

**Edited**

| File | Change |
| --- | --- |
| `lib/supabase/queries/articles.ts` | Add `getPendingArticles(options)` and `saveAnalysis(articleId, insert)`. |
| `lib/pipeline/types.ts` | Add `AnalyzeOptions`, `AnalysisSummary`, `ArticleAnalysisResult`, `AnalysisFailureReason`. |
| `app/api/scrape/route.ts` | Import `isAuthorized` from `lib/api/admin-auth.ts`; delete the local copy. |
| `.env.example` | Drop "— not yet wired up" from the OpenAI block. Both vars already exist. |
| `package.json` / `package-lock.json` | Already updated with the three pinned dependencies. |

## Implementation requirements

### `lib/ai/schema.ts`

- Zod schema with `.describe()` on every field — the bundled docs call out
  property descriptions as a direct quality lever for structured output:
  - `summary` — neutral, 3–6 short blocks, blank-line separated (that is what
    `splitIntoBlocks` turns into the bullets `AiSummaryCard` renders).
  - `sentimentScore` (−1…1), `sentimentLabel` (`positive|neutral|negative`).
  - `politicalFramingLabel` (`left|center|right|mixed|unclear`).
  - `leftPercentage` / `centerPercentage` / `rightPercentage` (0…100).
  - `confidence` (0…1), `framingNotes` (non-empty), `loadedTerms` (may be empty).
- A `normaliseAnalysis(raw)` function: round the percentages to integers; reject
  if the raw sum is more than 2 from 100; reconcile to exactly 100 by largest
  remainder; derive `biasScore`; clamp `sentimentScore` and `confidence`; trim
  strings; dedupe and cap `loadedTerms` at 12.
- Export the disclaimer as a module constant — the model must not author the
  legal wording. One sentence: the framing and sentiment figures are AI-estimated
  from the article text, not objective fact.

### `lib/ai/analyze-article.ts`

- `import "server-only"`.
- Read `OPENAI_API_KEY`; throw a named, actionable error if missing, in the same
  shape as `lib/supabase/server.ts`'s messages, never interpolating the value.
- Centralized `ANALYSIS_MODEL` constant.
- System prompt, straight from §19: neutral non-partisan analyst voice; the
  summary describes what the article reports without adopting its framing;
  framing judged **from article text only** — explicitly forbid inferring from the
  publication's name or reputation; the three percentages total 100; the label
  matches the strongest percentage unless confidence is low or the percentages
  are close, in which case `mixed`/`unclear`; weak evidence → `unclear` with low
  confidence, stated plainly as a correct answer rather than a failure; the output
  is AI-estimated, not objective truth.
- User message: source name, title, published date, and the truncated article
  text, clearly delimited.
- Set only non-default options: `temperature: 0.2`, `maxOutputTokens: 1200`,
  `abortSignal: AbortSignal.timeout(60_000)`.
- Return a discriminated union: `{ ok: true; analysis }` or
  `{ ok: false; reason; message }`. Retry once on invalid output or a transient
  failure; never retry a missing API key.
- Nothing here touches Supabase.

### `lib/supabase/queries/articles.ts`

- `getPendingArticles({ limit, articleIds })` — selects
  `id, title, url, published_at, raw_text, sources!inner ( id, name ), article_analyses ( id )`,
  ordered by `published_at` descending. When `articleIds` is supplied, chunk
  `.in("id", …)` at the existing `MAX_URLS_PER_IN_QUERY` ceiling rather than
  inventing a second limit. Apply the JS emptiness filter before returning a typed
  camelCase `PendingArticle[]`, never a raw row.
- `saveAnalysis(articleId, insert)` — insert the analysis row, then set
  `analyzed_at` only after that insert succeeds. Handle `23505` as a benign
  duplicate (`article_id` is unique) rather than an error, mirroring
  `insertArticle`. Append-only: no update or delete path for analyses.
- Keep the file's existing doc-comment style.

### `lib/pipeline/analyze.ts`

- `import "server-only"`.
- `DEFAULT_ANALYSIS_BATCH_SIZE = 5`, `MAX_ANALYSIS_BATCH_SIZE = 20`, and a
  `resolveBatchSize()` that reads `ANALYSIS_BATCH_SIZE`, warns and falls back on a
  non-integer or out-of-range value.
- `runAnalysis(options: AnalyzeOptions): Promise<AnalysisSummary>` — load pending
  (or selected) articles, batch, call the AI layer, normalize + derive, validate,
  save, count `analyzed` / `skipped` / `failed`, and stop when a batch is empty,
  when the caller's `limit` is reached, or when a whole batch made no progress
  (guard against an infinite loop if a write silently no-ops).
- One bad article never aborts the run.
- Logging: `console.info` for run started, N pending, per-batch
  analyzed/skipped/failed, and run completed; `console.warn` per article failure;
  a final summary object; then **one** `logs` row via `createLog` with event
  `analyze.summary` and the summary in `context`. Deliberately not `RunLogger` —
  that persists every line, which would write dozens of rows for one backfill.
  Mirror `lib/pipeline/scrape.ts` tone.
- Summary fields: `status`, `pending`, `analyzed`, `skipped`, `failed`,
  `batches`, `durationMs`, `failureReasons` (grouped by count, non-zero keys
  only), `articles` (per-article outcomes). `status` is `failed` only when there
  was work and every article failed — the same partial-failure rule `summarise`
  uses in `scrape.ts`.

### `lib/pipeline/types.ts`

- `AnalysisFailureReason` as a string union — at minimum
  `invalid-output | model-error | missing-text | insert-failed | update-failed`.
  Same reasoning as `RejectionReason`: an exhaustive union keeps the grouped tally
  type-checked and stops a typo silently splitting a bucket.
- `ArticleAnalysisResult`, `AnalysisSummary`, `AnalyzeOptions`
  (`limit?`, `articleIds?`, `batchSize?`). Types only — no `server-only` needed.

### `app/api/analyze/route.ts`

- `POST` only for the action (§14); `GET` returns `405` with `Allow: POST` and a
  plain explanation, as the scrape route does.
- `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 300`.
- `isAuthorized` first, before any database read or model call.
- Optional body, hand-validated in the scrape route's style: `limit` (integer
  ≥ 1), `articleIds` (array of non-empty strings), `batchSize` (1…
  `MAX_ANALYSIS_BATCH_SIZE`). Anything else → `400` naming the field.
- Zero pending → `200` with a `completed` summary and a plain message, not an
  error. Failures → `500` with the message only.
- Thin (§5): authorize, parse, delegate, respond. No SQL, no prompts, no model
  calls here.

### General

- Small functions, explicit types, no `any`, centralized limits and model
  constant, typed pipeline results, safe error handling.
- Validate every model output with Zod before saving; save only valid analyses;
  set `analyzed_at` only after the row is written.
- Use the AI SDK per the bundled version-matched docs, not memory.

## Security requirements

- `OPENAI_API_KEY` is server-only, read only in `lib/ai/analyze-article.ts`
  (which imports `server-only`); never `NEXT_PUBLIC_`. Already in `.env.example`
  and the §21 table.
- Do not expose the service role key, OpenAI key, or admin secret to the browser.
  No model call, Supabase write, or analysis run from browser code (§21).
- Admin secret via the `x-SKEW-admin-secret` header only, never the query string;
  `401` on missing or invalid, before any work.
- No credential is interpolated into an error message, log line, summary object,
  or response body.
- Do not weaken RLS or add `SECURITY DEFINER`; writes go through the existing
  service-role client. Article text sent to OpenAI is public news content already
  stored in Supabase — no user data leaves the system.

## Acceptance criteria

- `POST /api/analyze` with a valid admin secret analyzes all pending articles by
  default (currently 37), batching until none remain; returns a summary with
  `analyzed` / `skipped` / `failed` counts, `batches`, `durationMs`, and
  per-article failures.
- Pending detection uses the LEFT-JOIN/no-analysis-row rule, not `analyzed_at`
  alone — an article with `analyzed_at` set but no `article_analyses` row is
  re-picked up, and an article with an analysis row is never re-analyzed.
- Each saved analysis has: summary, sentiment score + label, bias label, three
  percentages summing to exactly 100, derived `bias_score` equal to
  `(right − left) / 100`, confidence, framing notes, loaded terms, disclaimer,
  model name; `analyzed_at` set only after save. Every row satisfies the DB
  constraints on the first try.
- Framing label ∈ {left, center, right, mixed, unclear}, matching the strongest
  percentage unless confidence is low or the percentages are close; weak evidence
  → `unclear` + low confidence. Invalid output retries once, then fails without
  saving anything.
- Missing/invalid admin secret → `401`. No secret in the URL. No browser exposure.
- Analyzed articles appear on the home feed and detail page (already wired).
- The console shows start, per-batch, and summary lines; the run leaves exactly
  one `stage = 'analyze'`, `event = 'analyze.summary'` row in `logs`.
- No schema change: `supabase/schema.sql` and `lib/supabase/types.ts` untouched.
- No embedding, pgvector, scheduler, cron, or UI code added.
- `npm run typecheck` and `npm run lint` pass; `npm run build` passes (new route).

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (new route + server modules)

## Manual test steps (after implementation)

1. Ensure `OPENAI_API_KEY` and `SKEW_ADMIN_SECRET` are set in `.env.local` (both
   already are), and that scraped-but-unanalyzed articles exist — 37 do, so
   `/api/scrape` is not needed first. Start `npm run dev` and **watch the
   dev-server terminal**; batch progress logs there (§17).

   ```bash
   export SKEW_ADMIN_SECRET="$(grep '^SKEW_ADMIN_SECRET=' .env.local | cut -d= -f2-)"
   ```

2. Smoke run first — 3 articles, so a prompt problem costs three calls:

   ```bash
   curl -s -X POST http://localhost:3000/api/analyze \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"limit":3}' | jq
   ```

3. Analyze all pending (default):

   ```bash
   curl -s -X POST http://localhost:3000/api/analyze \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" \
     -d '{}' | jq
   ```

   Expect a summary with `analyzed`, `skipped`, `failed`, `batches`, `durationMs`.

4. Analyze specific articles:

   ```bash
   curl -s -X POST http://localhost:3000/api/analyze \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"articleIds":["<uuid>"]}' | jq
   ```

5. Auth rejection — no header returns `401`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST \
     http://localhost:3000/api/analyze -d '{}'
   ```

6. Bad body — expect `400` naming the field:

   ```bash
   curl -s -X POST http://localhost:3000/api/analyze \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"limit":"all"}' | jq
   ```

7. Re-run step 3 immediately — it should report `0 analyzed` and `0 pending`,
   confirming idempotency and that no tokens were spent.

8. Open the home page (`/`) and a news detail page — newly analyzed articles now
   render with sentiment, framing percentages, confidence, summary, framing
   notes, loaded terms, and disclaimer.

9. Verify what was stored — Supabase Dashboard → SQL Editor:

   ```sql
   select a.title,
          an.sentiment_label,
          an.bias_label,
          an.left_percentage + an.center_percentage + an.right_percentage as pct_sum,
          round(an.bias_score::numeric, 3) as bias_score,
          round(((an.right_percentage - an.left_percentage) / 100.0)::numeric, 3) as expected_bias,
          an.confidence,
          an.model,
          a.analyzed_at
   from article_analyses an
   join articles a on a.id = an.article_id
   order by an.created_at desc;
   ```

   Every `pct_sum` must be `100`, `bias_score` must equal `expected_bias`, and no
   `analyzed_at` may be null.

10. Confirm the §19 pending rule — the case `analyzed_at IS NULL` alone gets
    wrong:

    ```sql
    -- Break one article: analysis row deleted, analyzed_at left set.
    delete from article_analyses
    where article_id = (select id from articles where analyzed_at is not null limit 1);
    ```

    Re-run step 3. That article must be re-analyzed even though its `analyzed_at`
    was non-null.

11. Confirm the run was durably logged:

    ```sql
    select created_at, level, event, message, context
    from logs
    where stage = 'analyze'
    order by created_at desc
    limit 10;
    ```
