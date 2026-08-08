# pgvector, embeddings, and Related Articles (AGENTS.md §20)

## Goal

Implement AGENTS.md §20 end to end:

1. Enable pgvector and add `article_analyses.embedding vector(1536)` with an IVFFlat cosine index.
2. Upgrade the AI analysis pipeline to generate and save an embedding for every article, plus a
   backfill pass that embeds the analyses that already exist without one.
3. Add `getRelatedArticles(articleId, embedding)` and render a Related Articles section on the news
   details page, showing up to 5 articles by cosine similarity — and nothing at all when the current
   article has no embedding.

---

## Skills read

- `.agents/skills/supabase/SKILL.md` — schema changes, security checklist (RLS, `SECURITY INVOKER`,
  pinned `search_path`, service-role exposure), "verify your work", and the rule that Supabase
  changes often so docs beat memory. Followed by fetching `https://supabase.com/changelog.md`
  (no pgvector/PostgREST breaking changes) and the pgvector / vector-columns / ivf-indexes docs.
- `.agents/skills/ai-sdk/SKILL.md` — "never write AI SDK code from memory; use the bundled,
  version-matched docs in `node_modules`." Followed by reading
  `node_modules/ai/docs/03-ai-sdk-core/30-embeddings.mdx` and
  `node_modules/@ai-sdk/openai/docs/03-openai.mdx` (embedding-models section).

## Existing code inspected

| File | What matters |
| --- | --- |
| `supabase/schema.sql` | Explicitly notes the embedding column is "deliberately NOT here yet". RLS on, grants revoked from `anon`/`authenticated`, `grant all … to service_role`. `set_updated_at` shows the house style for functions: `security invoker` + `set search_path = ''`. |
| `lib/supabase/types.ts` | Hand-written mirror of the schema. `article_analyses` Row/Insert/Update, and `Functions: Record<string, never>` — which must gain the RPC signature for `.rpc()` to typecheck. |
| `lib/supabase/queries/articles.ts` | `getRelatedArticles(articleId)` is a documented stub returning `[]`, with a comment saying §20 changes it "in place". `RELATED_ARTICLE_LIMIT = 5` already exists. `saveAnalysis` documents its insert-then-`analyzed_at` ordering as load-bearing. `getPendingArticles` is the §19 LEFT JOIN check. |
| `lib/supabase/mappers.ts` | `HomeArticleRow` → `HomeArticle`. The RPC returns flat columns, so it needs its own row type and mapper. |
| `lib/pipeline/analyze.ts` | `runAnalysis` = batch loop → `analyzeOne` → `saveAnalysis`, with console progress, a summary object, and one `logs` row per run. |
| `lib/pipeline/types.ts` | `AnalysisFailureReason`, `ArticleAnalysisResult`, `AnalysisSummary`, `AnalyzeOptions`. |
| `lib/ai/analyze-article.ts` | Provider seam: owns the model and prompt, never touches Supabase. Documents the Groq-instead-of-OpenAI deviation and says `OPENAI_API_KEY` is "still required … §20 embeddings need `text-embedding-3-small`". That sentence is now wrong (see decisions) and must be corrected. |
| `app/(site)/news/[id]/page.tsx` | Already calls `getRelatedArticles(article.id)` and renders `<RelatedStories articles={relatedArticles} />`. |
| `components/news/related-stories.tsx`, `related-story-card.tsx` | Already built, capped at 5, return `null` for an empty array. **No component changes are needed.** |
| `package.json` | `ai@^7`, `@ai-sdk/groq@^4`, `@ai-sdk/openai@^4`, `@supabase/supabase-js@2.111.0`, `zod@^4`. |

---

## Decisions and assumptions

### D1 — Embedding provider: Google, not OpenAI (approved deviation from §20)

Verified against the live API with the project's own key:

```
POST https://api.openai.com/v1/embeddings  →  429
{"error":{"message":"You have no credits remaining…","type":"insufficient_quota",
          "code":"credit_balance_exhausted"}}
```

`text-embedding-3-small` cannot run. Groq hosts no embedding models at all (checked
`GET /openai/v1/models` with the project key — zero matches for `embed`), so `GROQ_API_KEY` cannot
cover this the way it covered analysis.

**Decision (user-approved): use Google `gemini-embedding-2` with `outputDimensionality: 1536`.**
Free of charge on the AI Studio free tier, and 1536 is one of its recommended dimensions, so the
`vector(1536)` column §20 specifies is unchanged. This is the same shape of deviation the codebase
already documents for Groq vs §6, and it is recorded the same way: a comment block at the top of the
embedding module plus a row in the AGENTS.md §21 table.

- Add dependency `@ai-sdk/google@^4.0.39` (same major line as the installed `@ai-sdk/groq@^4` /
  `@ai-sdk/openai@^4`, both of which pair with `ai@^7`).
- New env var `GOOGLE_GENERATIVE_AI_API_KEY`, **server only**.
- `OPENAI_API_KEY` is now used by nothing. Leave it in `.env.example` and the §21 table but mark it
  unused, and fix the stale claim in `lib/ai/analyze-article.ts`'s header comment.
- Cosine distance is scale-invariant, so the fact that Google's MRL-truncated vectors are not
  re-normalised does not affect `<=>` ordering. No client-side normalisation.
- After installing, re-verify the factory name and provider-option names against
  `node_modules/@ai-sdk/google/docs/` rather than this file (ai-sdk skill rule). For reference, the
  installed `ai@7` core docs show `providerOptions.google.outputDimensionality` and the OpenAI
  provider exposes `.embedding(id)` / `.embeddingModel(id)` with `.textEmbeddingModel()` deprecated —
  expect the Google provider to match.

### D2 — AGENTS.md §20's backfill claim is wrong; an explicit backfill pass is required

§20 states that articles "whose `article_analyses` row exists but has `embedding IS NULL` will
automatically be picked up for embedding backfill on the next run" because pending detection uses
LEFT JOIN logic. That is not true: `getPendingArticles` selects articles where **no**
`article_analyses` row exists, so a row that exists with a null embedding is excluded by definition.

Every article in the database today is already analyzed, so without an explicit pass **no existing
article would ever get an embedding and Related Stories would never appear**.

**Decision:** `runAnalysis` gains a second phase. Phase 1 is the existing pending-analysis loop
(now also embedding). Phase 2 is an embedding backfill over `article_analyses` rows where
`embedding is null`. Phase 2 runs after phase 1, so it also repairs any article whose embedding call
failed moments earlier. Both phases respect `batchSize`; `limit` and `articleIds` continue to scope
phase 1 only (they are §19 analysis controls), and phase 2 is skipped entirely when `articleIds` is
given, so a targeted re-run stays targeted.

### D3 — `analyzed_at` is set only when the embedding is saved, and phase 2 repairs it

§20: "Update `analyzed_at` only after both analysis and embedding are saved."

Followed literally, with the failure path closed:

- Analysis saved **and** embedding saved → `analyzed_at` set. Article goes live.
- Analysis saved, embedding failed → analysis row written with `embedding = null`, `analyzed_at`
  left null. The article is invisible and not pending (it has an analysis row) — phase 2 picks it up,
  writes the embedding, **and sets `analyzed_at`**. Without that last part the article would be
  stranded forever, which is the §19 broken state in a new costume.
- Analysis failed → nothing written, article stays pending. Unchanged.

This preserves the existing insert-then-update ordering rationale in `saveAnalysis`.

### D4 — Cosine ordering needs a Postgres function; PostgREST cannot express `<=>`

`order by embedding <=> $1` has no supabase-js equivalent, so §20's query lands as a Postgres
function called through `.rpc()` — the pattern in Supabase's own vector-columns guide.

`public.match_related_articles(p_article_id uuid, p_embedding vector(1536), p_limit int)`:

- `language sql stable security invoker set search_path = ''` — matches the `set_updated_at`
  precedent and the skill's "prefer `SECURITY INVOKER`" rule. With `search_path` pinned empty,
  every table is schema-qualified and the operator is written `operator(extensions.<=>)`, because
  pgvector installs into `extensions` (confirmed in the Supabase pgvector docs:
  `create extension vector with schema extensions`).
- `set ivfflat.probes = 10` on the function. See D5.
- Grants mirror the tables: `revoke all on function … from anon, authenticated` (Postgres grants
  `EXECUTE` to `PUBLIC` by default, and a `public`-schema function is a Data API RPC endpoint), then
  `grant execute … to service_role`. `SECURITY INVOKER` already means an anon caller would fail on
  table permissions; the revoke is the second layer, matching the schema's stated two-layer posture.
- Filters: `embedding is not null`, `articles.analyzed_at is not null`, `id <> p_article_id`.
  Ordered by cosine distance ascending, `limit p_limit`.
- Returns flat columns (article fields + `source_id` / `source_name` + the analysis summary fields +
  `similarity`), because a set-returning function cannot produce PostgREST's nested embed shape.

### D5 — IVFFlat `lists = 10` with `ivfflat.probes = 10`

§20 requires an IVFFlat cosine index. Supabase's IVF guide warns the index should be built once the
table has enough data, and that "if the number of probes is the same as the number of lists, exact
nearest neighbor search will be performed and the planner won't use the index."

The corpus is ~40 rows. A default `lists = 100` would put well under one row in most cells, and with
`probes = 1` a query would scan one nearly-empty cell — Related Stories would come back short or
empty while looking like it worked. So: build the index with `lists = 10`, and pin
`ivfflat.probes = 10` on the function. Results are exact today; the index is in place, indexed and
ready, and the comment in `schema.sql` says plainly what to change as the corpus grows (raise
`lists` toward `rows / 1000`, drop `probes` below `lists`). Correctness now, no silent degradation.

### D6 — The vector never reaches the browser

`ArticleDetail` is passed to components, so putting a 1536-float array on it would serialise ~30 KB
into the RSC payload of every details page. Instead:

- `ArticleDetail` and `HomeArticle` are **unchanged**.
- A separate `getArticleEmbedding(articleId): Promise<number[] | null>` reads just the vector.
- The page runs it in `Promise.all` with `getArticleDetailById`, so this costs no extra round trip,
  and skips the RPC entirely when the embedding is null — which is exactly §20's "do not show the
  section when the current article has no embedding".
- `getRelatedArticles(articleId, embedding)` keeps the signature §20 names.

### D7 — PostgREST returns `vector` as a string

A `vector` column comes back from PostgREST as its text form (`"[0.1,0.2,…]"`), not a JSON array,
while inserts accept a JS array. So `Database` types it `embedding: string | null` on Row and
`number[] | string | null` on Insert/Update, and `getArticleEmbedding` parses defensively (already
an array → use it; string → `JSON.parse`; anything else or a length mismatch → `null` plus a
`console.warn`, never a throw that 500s a details page).

### D8 — Embedded text is fixed by one function

All vectors must be built identically or distances are meaningless. One helper builds the embedding
input as `title` + blank line + `raw_text`, truncated to `MAX_EMBEDDING_CHARS`, and both phase 1 and
phase 2 call it. Set `MAX_EMBEDDING_CHARS = 6_000` (~1.5k tokens) — Gemini embedding models cap
input around 2048 tokens, so this stays clear of a 400 while covering the top of an article, where
framing and subject are established. Confirm the current cap against the model card during
implementation and adjust the constant if it differs; either way a provider rejection must come back
as a typed failure, never an exception that takes the run down.

---

## Files likely to change

**New**

- `lib/ai/embed-article.ts` — the embedding provider seam (model, dimensions, truncation, typed result).

**Changed**

- `supabase/schema.sql` — extension, column, index, RPC function, grants.
- `lib/supabase/types.ts` — `article_analyses.embedding` on Row/Insert/Update; `Functions` entry for
  `match_related_articles`.
- `lib/supabase/queries/articles.ts` — `getRelatedArticles(articleId, embedding)`,
  `getArticleEmbedding`, `getAnalysesMissingEmbedding`, `saveEmbedding`; `saveAnalysis` takes the
  embedding and gates `analyzed_at` on it.
- `lib/supabase/mappers.ts` — `RelatedArticleRow` + `toRelatedArticle`.
- `lib/pipeline/analyze.ts` — embed alongside analyze; phase 2 backfill; new counters and logging.
- `lib/pipeline/types.ts` — new failure reasons and summary fields.
- `lib/ai/analyze-article.ts` — correct the now-stale `OPENAI_API_KEY` comment.
- `app/(site)/news/[id]/page.tsx` — fetch the embedding, pass it to `getRelatedArticles`.
- `package.json` / `package-lock.json` — add `@ai-sdk/google`.
- `.env.example` — add `GOOGLE_GENERATIVE_AI_API_KEY`, mark `OPENAI_API_KEY` unused.
- `AGENTS.md` — §21 env table row (§21 requires the table and `.env.example` stay in sync).

**Not changed:** `components/news/related-stories.tsx`, `related-story-card.tsx`,
`app/api/analyze/route.ts` (the route is a thin handler; all behaviour lives in the pipeline),
`HOME_SELECT`, `DETAIL_SELECT`, `lib/news/types.ts`.

---

## Implementation requirements

### 1. Schema (`supabase/schema.sql`)

Replace the "Deliberately NOT here yet" note with the real thing. Every statement idempotent, in
keeping with the file's stated contract.

```sql
create extension if not exists vector with schema extensions;

alter table public.article_analyses
  add column if not exists embedding extensions.vector(1536);

create index if not exists article_analyses_embedding_idx
  on public.article_analyses
  using ivfflat (embedding extensions.vector_cosine_ops)
  with (lists = 10);
```

Then the RPC function per D4/D5, followed by:

```sql
revoke all on function public.match_related_articles(uuid, extensions.vector, int)
  from anon, authenticated;
grant execute on function public.match_related_articles(uuid, extensions.vector, int)
  to service_role;
```

If `extensions.vector` errors, the extension is installed elsewhere — check with
`select extnamespace::regnamespace from pg_extension where extname = 'vector';` and qualify to match.
Comment the `lists` / `probes` reasoning (D5) inline so the next person knows what to tune.

### 2. Embedding module (`lib/ai/embed-article.ts`)

- `import "server-only"` — §21 forbids model calls from browser code, and the marker is what makes
  that a build error rather than a review comment.
- Header comment documenting D1: why Google and not OpenAI, with the verified quota error.
- Exports: `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS = 1536`, `MAX_EMBEDDING_CHARS = 6_000`,
  `buildEmbeddingInput({ title, rawText })`, and
  `embedArticle(input): Promise<{ ok: true; embedding: number[]; truncated: boolean } | { ok: false; reason: "embedding-failed"; message: string }>`.
- Missing `GOOGLE_GENERATIVE_AI_API_KEY` **throws** — same reasoning as `assertApiKey` in
  `analyze-article.ts`: a config fault affecting every article should stop the run, not fail 40 times.
  Never interpolate the key's value into a message (§21).
- `embed()` from `ai`, with `providerOptions.google.outputDimensionality: 1536`, an explicit
  `maxRetries` (do not inherit the default silently), and `abortSignal: AbortSignal.timeout(...)`.
- Validate the returned vector has exactly `EMBEDDING_DIMENSIONS` entries and no `NaN`; a wrong
  length is `ok: false`, never a row written that breaks every future distance.
- Every other failure returns `ok: false`. No throws for anything a run should survive.

### 3. Queries (`lib/supabase/queries/articles.ts`)

- `getRelatedArticles(articleId: string, embedding: number[]): Promise<HomeArticle[]>` — `.rpc()`
  with `p_limit: RELATED_ARTICLE_LIMIT`, mapped through `toRelatedArticle`. **A failure here logs and
  returns `[]`** rather than throwing: Related Stories is a secondary section and must never take
  down an article page. This is the one deliberate departure from the throw-on-error style of the
  other reads in this module — comment it.
- `getArticleEmbedding(articleId)` — UUID guard first (same reason `getArticleDetailById` has one:
  a non-UUID raises `22P02` and would render a 500 where the page wants a 404), then
  `article_analyses.embedding` by `article_id`, parsed per D7.
- `getAnalysesMissingEmbedding({ limit })` — `article_analyses` rows with `embedding is null`,
  inner-joined to `articles` for `id`, `title`, `raw_text`. Filter on `article_analyses`'s own
  column, never `.eq('articles.x', …)` (§21 gotcha). Returns a small typed shape, not rows.
- `saveEmbedding(articleId, embedding)` — updates `article_analyses.embedding`, then sets
  `articles.analyzed_at` (D3). Typed result, no throw.
- `saveAnalysis(articleId, row, embedding: number[] | null)` — includes the embedding in the insert
  and sets `analyzed_at` **only** when it is non-null. Extend `SaveAnalysisResult` so the caller can
  tell "saved with embedding" from "saved, embedding pending".

### 4. Pipeline (`lib/pipeline/analyze.ts`, `lib/pipeline/types.ts`)

- `analyzeOne` calls `analyzeArticle` and `embedArticle`. Run them with `Promise.all` — different
  providers, no shared rate limit, and it halves per-article latency. An embedding failure does not
  fail the article: it is recorded and the analysis is still saved.
- New phase 2 `backfillEmbeddings`, batched, looping until no rows remain, with the same
  stalled-batch guard the analysis loop already has (a batch where nothing was written means the
  next query returns the same rows — stop rather than spin).
- `AnalysisFailureReason` gains `embedding-failed` and `embedding-update-failed`.
- `AnalysisSummary` gains `embedded` (phase 1) and `backfilled` (phase 2). Keep the existing fields
  and the existing `status` rule.
- Logging in the established `[analyze] event — detail` style: `embedding-model` on start,
  `article-embedded`, `embedding-pending`, `backfill-started`, `article-backfilled`,
  `backfill-complete`, plus the counts in the final summary object and the single `logs` row.

### 5. Details page

```ts
const [article, embedding] = await Promise.all([
  getArticleDetailById(id),
  getArticleEmbedding(id),
]);

if (!article) notFound();

const relatedArticles = embedding
  ? await getRelatedArticles(article.id, embedding)
  : [];
```

No component changes — `RelatedStories` already renders `null` for an empty array.

---

## Security requirements

- `GOOGLE_GENERATIVE_AI_API_KEY` is server-only, read exclusively in `lib/ai/embed-article.ts`,
  never `NEXT_PUBLIC_*`, never in a message or log line.
- `lib/ai/embed-article.ts` starts with `import "server-only"`.
- The RPC is `SECURITY INVOKER` with `search_path` pinned to `''`; `EXECUTE` revoked from `anon` and
  `authenticated`, granted to `service_role`. RLS and the existing revokes on
  `article_analyses` stay exactly as they are.
- All embedding reads and writes go through the service-role client in server modules. No new API
  route, no browser-side Supabase or model call (§21).
- The details page keeps its Clerk gate ahead of every lookup, and the embedding fetch adds no way to
  probe which article ids exist.
- No raw vector reaches the browser (D6).

## Acceptance criteria

1. `article_analyses.embedding` exists as `vector(1536)` with an IVFFlat cosine index, and
   `supabase/schema.sql` + `lib/supabase/types.ts` both describe it.
2. `POST /api/analyze` on a pending article writes an analysis **and** a non-null embedding, and sets
   `analyzed_at` only once both are stored.
3. A second `POST /api/analyze` with everything already analyzed backfills embeddings for the
   pre-existing analyses and reports a non-zero `backfilled` in the summary.
4. Re-running once embeddings exist is a no-op: `analyzed`, `backfilled`, and `failed` are all 0.
5. A details page for an article with an embedding shows a Related Stories section of up to 5
   articles, never including the article being read.
6. A details page for an article with no embedding renders with no Related Stories section at all —
   no heading, no empty box.
7. An embedding-provider failure fails neither the run nor the page: the article keeps its analysis,
   the summary counts `embedding-failed`, and the next run repairs it.
8. `npm run typecheck`, `npm run lint`, and `npm run build` all pass.

## Checks to run

```bash
npm run typecheck
npm run lint
npm run build      # server modules, a query layer, and a page all change
```

Per AGENTS.md §22, report the exact output; do not claim a check passed without running it.

---

## Manual test steps

### 0. One-time setup

1. Get a free key at <https://aistudio.google.com/apikey> and add to `.env.local`:

   ```
   GOOGLE_GENERATIVE_AI_API_KEY=...
   ```

2. Supabase Dashboard → Database → Extensions → enable **vector**.
3. Supabase Dashboard → SQL Editor → New query → paste and run the pgvector section of
   `supabase/schema.sql` (extension, `alter table`, index, function, grants).
4. Confirm it landed:

   ```sql
   select column_name, udt_name
   from information_schema.columns
   where table_name = 'article_analyses' and column_name = 'embedding';
   -- expect: embedding | vector

   select indexname from pg_indexes
   where tablename = 'article_analyses' and indexname = 'article_analyses_embedding_idx';
   ```

5. Restart the dev server so the new env var is picked up:

   ```bash
   npm run dev
   ```

**Watch the terminal running `npm run dev`** — scrape and analysis progress is logged there
(AGENTS.md §17).

### 1. Backfill embeddings for the articles already analyzed

```bash
curl -i -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{}'
```

Expect in the terminal: `[analyze] backfill-started`, a run of `[analyze] article-backfilled` lines,
`[analyze] backfill-complete`, and a summary with `backfilled` equal to the number of stored
analyses. Response body is that same summary.

Confirm in the SQL Editor:

```sql
select count(*) filter (where embedding is not null) as with_embedding,
       count(*) as total
from public.article_analyses;
-- expect with_embedding = total
```

### 2. Re-run — should be a clean no-op

```bash
curl -s -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{}' | jq '{analyzed, backfilled, failed, failureReasons}'
```

Expect `analyzed: 0`, `backfilled: 0`, `failed: 0`, `failureReasons: {}`.

### 3. Related Stories on the details page

1. Open <http://localhost:3000>, sign in, and open any article.
2. Below the article body there is a **Related Stories** section with up to 5 cards.
3. The article being read is not among them.
4. Sanity-check the ordering against the database:

   ```sql
   select a.title, 1 - (an.embedding <=> (
            select embedding from public.article_analyses where article_id = '<ARTICLE_ID>'
          )) as similarity
   from public.article_analyses an
   join public.articles a on a.id = an.article_id
   where an.embedding is not null and a.id <> '<ARTICLE_ID>'
   order by similarity desc
   limit 5;
   ```

   The five titles should match the cards, in the same order.

### 4. The "no embedding, no section" rule

```sql
-- pick any article id, then:
update public.article_analyses set embedding = null where article_id = '<ARTICLE_ID>';
```

Reload that article's page: it renders normally with **no** Related Stories heading and no empty
container. Then restore it with one more `POST /api/analyze` (step 1) and confirm the section
returns.

### 5. End-to-end on fresh articles

```bash
curl -i -X POST http://localhost:3000/api/scrape \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{"limitPerSource": 3}'

curl -i -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{}'
```

The newly scraped articles should come out of one analyze run with both an analysis and an
embedding, appear on the home page, and carry a populated Related Stories section — no second pass
needed.
