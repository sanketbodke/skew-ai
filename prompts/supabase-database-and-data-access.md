# Supabase Database and Data Access

## Goal

Stand up SKEW's Supabase data layer and wire the UI to it:

1. **Schema** — the six core tables from AGENTS.md §7 (`sources`, `articles`,
   `article_analyses`, `logs`, `oxylabs_schedules`, `oxylabs_schedule_runs`) in
   `supabase/schema.sql`, **without** the `embedding` column (that arrives in §20
   after pgvector is enabled).
2. **Seed** — `supabase/seed.sql` inserting the five AGENTS.md §11 example sources
   (Reuters, NPR, Fox News, BBC, The Guardian) as active rows with their homepage
   `listing_url`s.
3. **Types** — a hand-written `Database` type plus row/insert convenience types in
   `lib/supabase/types.ts`.
4. **Client** — a server-only service-role Supabase client factory.
5. **Queries** — typed read functions for the pages (analyzed articles, single
   article detail, sources) plus a small logs writer.
6. **Wire pages** — point the home feed and news detail page at these queries via
   a mapping layer, replacing the mock source, with empty/not-found states.

This is the foundational data layer. The scraping, scheduler, and AI-analysis
pipelines are **out of scope** (separate tasks) — but the schema and query
surfaces they depend on are created here. The `embedding` column, real
`getRelatedArticles`, and the Related Stories data source are deferred to §20.

## Deltas from the reference draft

This prompt follows the reference draft's scope and structure. Where it differs,
it is because the draft targeted a different file layout or would not run:

**Adapted to this repo's actual layout** — the draft's `lib/types.ts`,
`lib/mock/news.ts`, `app/page.tsx`, `components/ui/news-card.tsx`,
`NewsArticleCard` / `NewsArticleDetail`, Next 16.2.10 and Node v24 do not exist
here. The real equivalents are listed under "Existing code inspected". The draft's
"mock cluster → single-article schema" section is therefore dropped entirely: this
repo's view models were written to mirror `articles ⨝ article_analyses ⨝ sources`
already, so **no component and no view-model type changes are needed**. See
"View models already match".

**Adopted from the draft** — `dynamic = "force-dynamic"` on both pages;
`lib/supabase/mappers.ts` as its own module; `queries/sources.ts` and
`queries/logs.ts`; `create extension if not exists pgcrypto`; `debug` in the log
levels; the draft's column naming (`sources.active`, `oxylabs_schedules.cron`,
text `schedule_id` as the runs FK, `runs.processed`); `getArticleDetailById` as
the detail query name; idempotent seed via `on conflict (listing_url) do nothing`.

**Corrected** — four things in the draft that would misbehave:

- `getArticleDetailById(id)` had no UUID guard, so the draft's own manual step 8
  (`/news/does-not-exist`) raises Postgres `22P02` and 500s instead of rendering
  `not-found`. A UUID check runs before the query.
- `numeric(4,3)` scores can surface as strings through PostgREST. Scores are
  `real`.
- `raw_text text not null default ''` and nullable `framing_notes` / `disclaimer`
  contradict §13 (meaningful body required before saving) and §19 (both fields
  must be saved). All three are `not null` with no empty default.
- `unique (schedule_id, run_id, job_id)` does not deduplicate when `job_id` is
  null, because NULLs never collide. Uses `nulls not distinct`.

**Added** — the `revoke`/`grant` block (the securing-your-api doc's second layer
under RLS), a `set_updated_at` trigger for `oxylabs_schedules.updated_at`, and the
`next.config.ts` image-host change, without which the first real scraped image
fails the `picsum.photos`-only allowlist.

## Skills read

- `.agents/skills/supabase/SKILL.md` (identical to `.claude/skills/supabase`) →
  verify against the changelog before implementing; **enable RLS on every table in
  an exposed schema**; never expose the service-role key to the browser; newly
  created tables may not be auto-exposed to the Data API (we deliberately keep
  them unexposed and read via service role); `SECURITY DEFINER` bypasses RLS; the
  joined-table filter gotcha; pin package versions + commit the lockfile.
- `https://supabase.com/changelog.md` (fetched, not recalled). Applicable
  breaking changes:
  - **2026-04-28 — Data API auto-exposure removed.** New `public` tables are no
    longer auto-exposed (enforced for all projects from 2026-10-30). Harmless
    here: reads go through `service_role`, which keeps full privileges. The schema
    writes the grants explicitly rather than relying on any default.
  - **2026-05-08 — Node 20 dropped** (from 2026-06-30). Local Node is v26.3.0.
  - **2025-08-12 — `ws` transport required for Node < 22.** Not applicable.
  - **2026-07-22 — extension version pinning deprecated.** The one
    `create extension` below carries no version clause.
- `https://supabase.com/docs/guides/api/securing-your-api.md` → the grant model,
  and the `alter default privileges … revoke` + `grant … to service_role` pattern
  for a backend-only project.
- `https://supabase.com/docs/reference/javascript/typescript-support` →
  `createClient<Database>(...)`, and `.overrideTypes<T, { merge: false }>()` as the
  current way to type a join result (`.returns<T>()` is no longer documented).
- `node_modules/next/dist/docs/` (Next **16.2.12**), verified not recalled:
  - `01-app/01-getting-started/06-fetching-data.md` — Server Components may query
    a database directly; credentials stay out of the client bundle.
  - `01-app/01-getting-started/08-caching.md` — `use cache` requires
    `cacheComponents: true`, which this project does **not** set. Do not add
    `use cache` or `cacheLife`.
  - `01-app/02-guides/data-security.md` — the Data Access Layer pattern: one
    internal module owns DB access; pages call it and never build queries.
- AGENTS.md §5 (layer separation), §7 (schema fields), §8–§13 (fields the scraper
  populates), §14–§15 (route/secret conventions — future tasks), §19 (analysis
  fields + card/detail display requirements), §20 (pgvector deferral), §21 (env
  vars, server/client boundary, joined-table filter gotcha), §22 (checks).

## Existing code inspected

- `package.json` → Next **16.2.12**, React 19.2.4, TS 5, Tailwind v4,
  `@clerk/nextjs` v7. **No Supabase package installed.** Node **v26.3.0**.
  `server-only` is present transitively via Next but is not a direct dependency.
- `.env.local` → already contains `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. `.env.example`
  already lists all three under a "not yet wired up" heading.
- No `supabase/` dir, no `lib/supabase/`, no Supabase CLI, no `.mcp.json` →
  **schema is applied by the user in the Dashboard SQL Editor**, matching
  AGENTS.md §7.
- `lib/news/types.ts` → the view models `HomeArticle`, `ArticleDetail`,
  `ArticleAnalysisSummary`, `ArticleAnalysisDetail`, `SentimentLabel`, `BiasLabel`,
  `ArticleSourceSummary`. Its header comment already states it mirrors
  `articles ⨝ article_analyses ⨝ sources` and is meant to be fed by
  `lib/supabase/queries/articles.ts`.
- `lib/news/mock-articles.ts` (561 lines of `ArticleDetail` fixtures, slug ids,
  `picsum.photos` images) and the three seams that read it:
  `lib/news/get-home-articles.ts` (`HOME_ARTICLE_LIMIT = 12`),
  `lib/news/get-article.ts`, `lib/news/get-related-articles.ts`
  (`RELATED_ARTICLE_LIMIT = 5`).
- **Verified by grep:** the only importers of the mocks are those three seam
  files, and the only importers of the seams are the two pages.
  `app/design-system/page.tsx` does **not** use mock article data — so deleting
  the mocks breaks nothing.
- `app/(site)/page.tsx` → `await getHomeArticles()`, renders `NewsCard`s, and
  **already has an empty state**: "No analyzed articles yet. Run a scrape and
  analysis pass to populate the feed."
- `app/(site)/news/[id]/page.tsx` → Clerk gate (`await auth()`,
  `redirectToSignIn`) → `getArticleById(id)` → `notFound()` →
  `getRelatedArticles(article.id)`. `generateMetadata` calls the detail query too,
  so one render hits it twice.
- Components consuming the view models: `components/news/news-card.tsx`,
  `article-header.tsx`, `article-hero.tsx`, `article-body.tsx`,
  `bias-distribution.tsx`, `related-stories.tsx`, `related-story-card.tsx`;
  `components/analysis/{bias-analysis-card,ai-summary-card,sentiment-card}.tsx`;
  `components/ui/{bias-meter,badge,chip,button}.tsx`.
  `news-card.tsx` and `article-hero.tsx` both already handle `imageUrl === null`;
  `related-stories.tsx` already returns `null` for an empty array.
- `lib/format.ts` → `formatPublishedDate`, `formatFullDate`, `splitIntoBlocks`,
  `formatReadTime`, `formatSentimentScore`, `formatConfidence`, `titleCase`.
  **Components call these themselves** — the mappers must not duplicate them.
- `next.config.ts` → `remotePatterns` allows `https://picsum.photos/**` only, with
  a comment saying to replace it once scraping stores `image_url`.
- Clerk (prior task): pages are async Server Components; `/news/[id]` gates itself
  with `await auth()` (not `proxy.ts`, which is a bare `clerkMiddleware()`). Home
  is public.

## View models already match

The reference draft needed a mapping section because its card type modelled a
*cluster of sources* (`sourceCount`, `topSources`, `SourceLean`). This repo has no
such type. `lib/news/types.ts` was written against AGENTS.md §7/§19 and is a
one-to-one match for the real join:

| View model field | Source column |
| --- | --- |
| `id`, `title`, `url`, `imageUrl`, `publishedAt` | `articles.{id,title,url,image_url,published_at}` |
| `source.{id,name}` | `sources.{id,name}` |
| `rawText`, `analyzedAt` (detail only) | `articles.{raw_text,analyzed_at}` |
| `analysis.sentimentScore` / `sentimentLabel` | `article_analyses.sentiment_{score,label}` |
| `analysis.biasLabel` | `article_analyses.bias_label` |
| `analysis.{left,center,right}Percentage` | `article_analyses.{left,center,right}_percentage` |
| `analysis.confidence` | `article_analyses.confidence` |
| `analysis.{summary,framingNotes,loadedTerms,disclaimer,model}` (detail only) | `article_analyses.{summary,framing_notes,loaded_terms,disclaimer,model}` |

So the mappers are pure snake_case → camelCase with timestamp normalisation. **No
component changes, no view-model type changes, no `news-card.tsx` edit.** The one
column with no view-model home is `bias_score` — it is stored (§7 requires it) and
simply not displayed; the cards show the percentages and label instead.

Only analyzed articles are shown (§18: "articles only appear on the homepage after
`analyzed_at` is set"). `getHomeArticles` inner-joins `article_analyses` so
unanalyzed rows never surface — which also covers the §19 case where `analyzed_at`
is set but the analysis row was deleted.

## Decisions / assumptions

- **Package**: install `@supabase/supabase-js` v2 only, plus `server-only` as a
  direct dependency. **Not** `@supabase/ssr` — auth is Clerk (§6: "Do not use
  Supabase Auth"), and all DB access is server-side/service-role, so cookie-based
  SSR clients aren't needed. Install exact-pinned
  (`npm install --save-exact @supabase/supabase-js@2.111.0 server-only@0.0.1`);
  commit `package-lock.json`.
- **Single client**: `lib/supabase/server.ts` exposing `createServiceClient()`
  (service-role key, `import "server-only"`,
  `auth: { persistSession: false, autoRefreshToken: false }`). **No browser
  client** — nothing client-side reads Supabase; the anon key stays reserved.
  Memoise the client in a module-level variable so one instance is reused instead
  of one per call.
- **Security / RLS**: `enable row level security` on **all six** tables and
  **create no anon/authenticated policies**; additionally revoke the
  `anon`/`authenticated` grants and grant `service_role`. The Data API therefore
  exposes nothing to the browser even if the anon key leaks, and every app
  read/write goes through the service-role client (which bypasses RLS by design).
- **Large-int precision (§18)**: Oxylabs `schedule_id` / `run_id` / `job_id` are
  64-bit and unsafe as JS numbers, so they are stored as **`text`**. Never parsed
  as numbers.
- **IDs are `uuid`** (`gen_random_uuid()`); timestamps `timestamptz`.
  `articles.image_url` and `articles.published_at` are **`not null`** (§7/§13:
  required before saving). `article_analyses.article_id` is **unique** (one
  analysis per article), enabling the §19 LEFT-JOIN pending check and the §20
  embedding backfill.
- **Percentage integrity**: `left/center/right_percentage` are `int` 0–100 with a
  table `check (left + center + right = 100)`; scores are `real` with range
  checks; labels are `text` with `check (... in (...))` constraints.
- **Article ids become UUIDs**, so URLs are `/news/<uuid>`.
  `getArticleDetailById` returns `null` for any id that is not a UUID **before
  querying** — otherwise Postgres raises `22P02` and the page 500s instead of
  404ing.
- **Timestamps normalised to ISO-8601 UTC** in the mappers
  (`new Date(value).toISOString()`), because PostgREST returns `+00:00` offsets
  and the view models document ISO-8601 UTC.
- **Page freshness**: add `export const dynamic = "force-dynamic"` to
  `app/(site)/page.tsx` and `app/(site)/news/[id]/page.tsx` so they always reflect
  current DB state. The detail page is dynamic anyway via Clerk's `auth()`; home
  has no other dynamic API and would otherwise risk being prerendered with an
  empty feed. Do **not** add `use cache` (see the caching doc note above).
- **Joined-filter gotcha (§21)**: never `.eq('foreignTable.col', v)`. Requiring an
  analysis is done with the `article_analyses!inner(...)` embed hint, not a
  foreign-column filter.
- **Query result typing**: hand-written `Relationships: []` cannot drive join
  inference, so joined selects declare an explicit local row interface and use
  `.overrideTypes<Row[], { merge: false }>()`. No `any`, no non-null assertions.
- **Mocks are deleted, not kept.** Nothing but the three seam files imports them
  (verified above), and the home page's empty state already covers a fresh
  database.
- **`getRelatedArticles` ships as a documented stub returning `[]`** — similarity
  needs embeddings, and pgvector is §20 work. `[]` makes `RelatedStories` render
  `null`, which is exactly the "no embedding → no section" behaviour §20
  specifies. The page keeps its call site so §20 is a one-file change.
- **Schema application**: no CLI/MCP available → deliver `supabase/schema.sql` +
  `supabase/seed.sql` for the user to run in the Dashboard SQL Editor. Both are
  idempotent and safe to re-run. I cannot execute SQL against the project from
  here; I verify the code layer with typecheck/lint/build and give exact SQL run
  steps.
- **Scope guard**: no scraping, analysis, scheduler, API routes, or embedding
  column now.

## Files to add / change

**Add**

- `supabase/schema.sql` — six tables, constraints, indexes, RLS + grants.
- `supabase/seed.sql` — five active sources, idempotent.
- `lib/supabase/types.ts` — `Database` type + row/insert types.
- `lib/supabase/server.ts` — `createServiceClient()` (server-only, service-role).
- `lib/supabase/queries/articles.ts` — `getHomeArticles()`,
  `getArticleDetailById(id)`, `getRelatedArticles(articleId)` stub,
  `HOME_ARTICLE_LIMIT`, `RELATED_ARTICLE_LIMIT`.
- `lib/supabase/queries/sources.ts` — `getActiveSources()`, `getAllSources()`.
- `lib/supabase/queries/logs.ts` — `createLog(entry)` writer,
  `getRecentLogs(limit = 50)`.
- `lib/supabase/mappers.ts` — `toHomeArticle(row)`, `toArticleDetail(row)`,
  `leanFromLabel(biasLabel)`, and an ISO-normalising `toIsoUtc(value)` helper.

**Change**

- `package.json` / `package-lock.json` — add `@supabase/supabase-js`,
  `server-only`.
- `.env.example` — Supabase block loses "not yet wired up"; note that
  `SUPABASE_SERVICE_ROLE_KEY` is the only credential the app uses today and the
  two `NEXT_PUBLIC_` values are reserved for a future browser client.
- `lib/news/types.ts` — re-export `SentimentLabel` / `BiasLabel` from
  `lib/supabase/types.ts` so the DB is the single source of truth for the label
  unions; every existing `@/lib/news/types` import keeps working. Update the
  header comment (the "later" it describes has happened).
- `app/(site)/page.tsx` — import `getHomeArticles` from the queries module, map
  through `toHomeArticle`, add `dynamic = "force-dynamic"`. **No JSX change** —
  the empty state already exists.
- `app/(site)/news/[id]/page.tsx` — `getArticleDetailById` + `toArticleDetail`,
  `getRelatedArticles` from the queries module, add
  `dynamic = "force-dynamic"`. Clerk gate, `notFound()`, and the component tree
  stay exactly as they are.
- `next.config.ts` — replace the `picsum.photos` pattern.

**Delete**

- `lib/news/mock-articles.ts`, `lib/news/get-home-articles.ts`,
  `lib/news/get-article.ts`, `lib/news/get-related-articles.ts`.
  Confirm with a grep that nothing still imports them.

## Implementation requirements

### `supabase/schema.sql`

```sql
-- extensions
create extension if not exists pgcrypto;  -- gen_random_uuid()

-- sources
create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  listing_url text not null unique,       -- homepage entry page only (§9)
  parser_strategy text,                   -- null = generic extraction (§11)
  active boolean not null default true,   -- only active sources are scraped (§8)
  logo_url text,
  created_at timestamptz not null default now()
);

-- articles (append-only; §10)
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources(id) on delete cascade,
  url text not null unique,              -- original URL, dedupe key (§10)
  canonical_url text unique,             -- second dedupe key; nullable
  title text not null,
  image_url text not null,               -- required before saving (§13)
  published_at timestamptz not null,     -- required before saving (§13)
  raw_text text not null,                -- cleaned body (§13); no empty default
  scraped_at timestamptz not null default now(),
  analyzed_at timestamptz,               -- null until analysis saved (§19)
  created_at timestamptz not null default now()
);
create index if not exists articles_source_id_idx on public.articles(source_id);
create index if not exists articles_published_at_idx on public.articles(published_at desc);
create index if not exists articles_analyzed_at_idx on public.articles(analyzed_at);

-- article_analyses (one per article; §19) — no embedding column yet (§20)
create table if not exists public.article_analyses (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null unique references public.articles(id) on delete cascade,
  summary text not null,
  sentiment_score real not null check (sentiment_score between -1 and 1),
  sentiment_label text not null check (sentiment_label in ('positive','neutral','negative')),
  bias_score real not null check (bias_score between -1 and 1),   -- (right − left) / 100 (§7)
  bias_label text not null check (bias_label in ('left','center','right','mixed','unclear')),
  left_percentage int not null check (left_percentage between 0 and 100),
  center_percentage int not null check (center_percentage between 0 and 100),
  right_percentage int not null check (right_percentage between 0 and 100),
  confidence real not null check (confidence between 0 and 1),
  framing_notes text not null,
  loaded_terms text[] not null default '{}',
  disclaimer text not null,
  model text not null,
  created_at timestamptz not null default now(),
  constraint article_analyses_percentages_sum
    check (left_percentage + center_percentage + right_percentage = 100)
);

-- logs (§7)
create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'info' check (level in ('debug','info','warn','error')),
  stage text not null,                   -- 'scrape' | 'analyze' | 'schedule' | 'cron'
  event text not null,
  message text,
  context jsonb,
  source_id uuid references public.sources(id) on delete set null,
  article_id uuid references public.articles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists logs_created_at_idx on public.logs(created_at desc);

-- oxylabs_schedules (§18; ids stored as text for 64-bit precision)
create table if not exists public.oxylabs_schedules (
  id uuid primary key default gen_random_uuid(),
  schedule_id text not null unique,
  source_id uuid not null unique references public.sources(id) on delete cascade,
  cron text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- oxylabs_schedule_runs (§18; run/job ids as text)
create table if not exists public.oxylabs_schedule_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id text not null references public.oxylabs_schedules(schedule_id) on delete cascade,
  run_id text not null,
  job_id text,
  result_status text,                    -- Oxylabs done | pending | faulted
  processed boolean not null default false,
  created_at timestamptz not null default now(),
  -- nulls not distinct: without it a null job_id never collides and the row
  -- is re-inserted on every poll.
  constraint oxylabs_runs_unique unique nulls not distinct (schedule_id, run_id, job_id)
);
create index if not exists oxylabs_runs_schedule_idx
  on public.oxylabs_schedule_runs(schedule_id, processed);
```

**`updated_at` trigger** — `oxylabs_schedules` is the one table with `updated_at`:

```sql
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists oxylabs_schedules_set_updated_at on public.oxylabs_schedules;
create trigger oxylabs_schedules_set_updated_at
  before update on public.oxylabs_schedules
  for each row execute function public.set_updated_at();
```

`security invoker` + the pinned empty `search_path` are required by the Supabase
security checklist and by the advisor's `function_search_path_mutable` rule. No
`SECURITY DEFINER` anywhere.

**RLS and grants** — at the end of the file, after all tables:

```sql
-- RLS: enable on every table; no anon/authenticated policies →
-- all access is via the server service-role client (which bypasses RLS).
alter table public.sources enable row level security;
alter table public.articles enable row level security;
alter table public.article_analyses enable row level security;
alter table public.logs enable row level security;
alter table public.oxylabs_schedules enable row level security;
alter table public.oxylabs_schedule_runs enable row level security;

-- Second layer: SKEW has no browser-side Supabase access, so revoke the Data API
-- grants outright rather than relying on RLS alone.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public
  revoke all on tables from anon, authenticated;

grant all on all tables in schema public to service_role;
```

Add a comment noting that a future browser-side read needs **both** a grant and an
explicit RLS policy.

### `supabase/seed.sql`

```sql
insert into public.sources (name, listing_url, active) values
  ('Reuters',      'https://www.reuters.com/',        true),
  ('NPR',          'https://www.npr.org/',            true),
  ('Fox News',     'https://www.foxnews.com/',        true),
  ('BBC',          'https://www.bbc.com/news',        true),
  ('The Guardian', 'https://www.theguardian.com/us',  true)
on conflict (listing_url) do nothing;
```

Header comment: seed data, safe to re-run, edit here rather than in scraping code
(§7 forbids hardcoded source URLs in scraping logic). `parser_strategy` and
`logo_url` are left null — the scraping task sets a per-source strategy if generic
extraction proves insufficient (§11); inventing strategy names now would be
guessing at a parser that does not exist.

### `lib/supabase/server.ts`

```ts
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

let client: SupabaseClient<Database> | null = null;

export function createServiceClient(): SupabaseClient<Database> {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing Supabase env vars (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). See .env.example.",
    );
  }

  client = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
```

`import "server-only"` is the first line — a build-time guarantee this module
never reaches a client bundle (§21). Never log or interpolate the key value. Doc
comment: service role bypasses RLS, so this is the only way SKEW touches the
database and it must only ever be imported by server modules.

### `lib/supabase/types.ts`

Hand-write a `Database` interface (`public.Tables.<table>.{Row,Insert,Update}` plus
`Relationships: []`) matching `schema.sql` exactly — no CLI is available to
generate it. Export convenience row/insert types (`Source`, `Article`,
`ArticleAnalysis`, `Log`, `OxylabsSchedule`, `OxylabsScheduleRun`, and `*Insert`).
`loaded_terms` → `string[]`; `context` → `Json | null`. `Insert` makes
defaulted/generated columns optional; `Update` is fully partial. Export
`SentimentLabel` and `BiasLabel` here (the DB is the source of truth, §7) and
re-export them from `lib/news/types.ts`. File header: this mirrors
`supabase/schema.sql` and both must be updated together. No `any`.

### Queries (`lib/supabase/queries/*.ts`)

- `getHomeArticles(limit = HOME_ARTICLE_LIMIT)`:
  `.from('articles').select('*, sources!inner(*), article_analyses!inner(*)')
  .not('analyzed_at','is',null).order('published_at',{ascending:false}).limit(limit)`.
  Return typed rows (article + source + analysis). Handle an embed arriving as an
  array or an object.
- `getArticleDetailById(id)`: return `null` immediately if `id` fails a UUID
  regex; otherwise the same select with `.eq('id', id).maybeSingle()`.
  `maybeSingle()` — not `single()` — so a miss is `data: null`, not an error.
  Returns `null` when the row exists but has no analysis.
- `getRelatedArticles(articleId)`: stub returning `[]`, doc-commented as §20 work
  (the signature gains the `embedding` argument then). Reference the parameter so
  lint stays clean.
- `getActiveSources()` / `getAllSources()`: select from `sources`; `.eq('active',
  true)` is an own-table filter, which is fine.
- `createLog(entry)`: insert one row into `logs`. `getRecentLogs(limit = 50)`
  ordered `created_at desc`.
- All throw on `error` with a message naming the query and `error.message` — never
  the key or the client config. Do not swallow errors into empty arrays; a broken
  query must not look like an empty database. Small functions, explicit return
  types.

### Mappers (`lib/supabase/mappers.ts`)

Pure functions turning query rows into `HomeArticle` / `ArticleDetail` per the
table in "View models already match". Because components call `lib/format.ts`
themselves, the mappers do **not** format dates, compute read time, or split text
into blocks — they only rename fields and normalise timestamps via
`toIsoUtc(value)`. Also export `leanFromLabel(biasLabel)` (`left → left`,
`right → right`, everything else → `center`) for later use by any lean-styled UI.
No non-null assertions: `!inner` guarantees the embed at the SQL level, so narrow
with a check that throws a descriptive error if it is unexpectedly absent.

### Page wiring

- `app/(site)/page.tsx`: `export const dynamic = "force-dynamic"`, fetch + map,
  render the existing grid, keep the existing empty state.
- `app/(site)/news/[id]/page.tsx`: `export const dynamic = "force-dynamic"`, keep
  the Clerk gate ahead of the lookup, `const row = await getArticleDetailById(id)`,
  `if (!row) notFound()`, map via `toArticleDetail`, keep the existing component
  tree. `generateMetadata` uses the same query.

### Config

`next.config.ts` — `picsum.photos` dies with the mocks, and real article images
come from per-source CDNs unknown until scraping runs. Replace with a single
`https` wildcard `remotePatterns` entry plus a comment recording the trade-off:
every optimised `src` originates from `articles.image_url`, which only our own
pipeline writes, for allow-listed sources only. Narrow to concrete hostnames once
the scraper shows which CDNs actually appear.

## Security requirements

- `SUPABASE_SERVICE_ROLE_KEY` is **server-only**: referenced solely in
  `lib/supabase/server.ts`, which begins with `import "server-only"`. It never
  appears in a `NEXT_PUBLIC_` var, a client component, a thrown error message, or
  a log line.
- Only `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the
  browser; the service key never does.
- RLS enabled on all six tables with **no** anon/authenticated policies, and their
  grants revoked → the Data API exposes nothing publicly even if the anon key
  leaks.
- The one database function is `security invoker` with `set search_path = ''`. No
  `SECURITY DEFINER` anywhere.
- Query inputs: article ids are UUID-validated before use; every other value
  reaching Postgres goes through supabase-js parameter binding, never string
  concatenation.
- The details page keeps its Clerk gate ahead of the article lookup, so the DB is
  not queried for signed-out visitors.
- `.env.example` holds placeholders only; real keys stay in `.env.local`
  (gitignored). Package versions pinned exactly, lockfile committed.

## Acceptance criteria

- `supabase/schema.sql` + `supabase/seed.sql` run cleanly in the Dashboard SQL
  Editor and are safe to re-run; all six tables exist with the stated constraints,
  indexes, and RLS enabled; five active sources seeded.
- Every table reports `rowsecurity = true`, and `anon` / `authenticated` hold no
  privileges on any of them.
- `lib/supabase/types.ts` matches `schema.sql` column-for-column.
- `npm run typecheck`, `npm run lint`, and `npm run build` all pass.
- Home (`/`) renders from Supabase: the existing empty state on an empty DB; once
  analyzed articles exist, cards show source, published date, framing meter,
  framing label, sentiment, and confidence (§19).
- `/news/<uuid>` renders detail from Supabase for a real analyzed article;
  `notFound()` for unknown or unanalyzed ids. **`/news/not-a-uuid` 404s too — it
  does not 500.** Related Stories is absent — reserved for §20.
- Signed-out visitors to `/news/<id>` are still redirected to `/sign-in`.
- No service-role key or non-public value in the client bundle.
- The four mock/seam files are gone and nothing imports them;
  `app/design-system/page.tsx` still builds.
- `.env.example`, `supabase/schema.sql`, and `lib/supabase/types.ts` are mutually
  consistent (§7).

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (new server modules + changed pages affect the build)

Report the actual output of each.

## Manual test steps

1. **Apply schema**: Supabase Dashboard → SQL Editor → paste `supabase/schema.sql`
   → Run. Expect "Success. No rows returned". Confirm six tables in the Table
   Editor with RLS "Enabled" on each.
2. **Seed sources**: run `supabase/seed.sql` → confirm five rows in `sources`, all
   `active = true`.
3. **Verify the lockdown** — in the SQL Editor:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
-- expect rowsecurity = true for all six tables

select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated');
-- expect zero rows
```

4. Ensure `.env.local` has the three Supabase vars (already present).
5. `npm run dev`.
6. Visit `http://localhost:3000/` → the **empty state** ("No analyzed articles
   yet…"). No console or terminal errors.
7. Visit `/news/00000000-0000-0000-0000-000000000000` while signed in → Next.js
   `not-found`.
8. Visit `/news/does-not-exist` → `not-found`, **not** a 500 or a Postgres `22P02`
   in the terminal.
9. Sign out, visit any `/news/<id>` → redirected to `/sign-in`.
10. **Smoke-test row** — in the SQL Editor:

```sql
with new_article as (
  insert into public.articles (
    source_id, url, canonical_url, title, image_url, published_at, raw_text, analyzed_at
  )
  select
    s.id,
    'https://www.reuters.com/world/skew-smoke-test-1',
    'https://www.reuters.com/world/skew-smoke-test-1',
    'Smoke test article for the SKEW data layer',
    'https://picsum.photos/seed/skew-smoke/800/450',
    now() - interval '2 hours',
    e'First paragraph of the smoke test body.\n\nSecond paragraph, long enough to make the read-time estimate sensible.',
    now()
  from public.sources s
  where s.name = 'Reuters'
  returning id
)
insert into public.article_analyses (
  article_id, summary, sentiment_score, sentiment_label, bias_score, bias_label,
  left_percentage, center_percentage, right_percentage, confidence,
  framing_notes, loaded_terms, disclaimer, model
)
select
  id, 'A neutral one-paragraph summary used to smoke-test the read path.',
  -0.20, 'negative', -0.10, 'center',
  25, 60, 15, 0.72,
  'Framing notes used for the smoke test.',
  array['smoke test', 'placeholder'],
  'Political framing is AI-estimated from the article text alone.',
  'gpt-4o-mini'
from new_article;
```

11. Reload `/` → one card: "Reuters · <date>", the title, the framing meter at
    25/60/15, `Negative` and `Center` badges, "72% confidence".
12. Click the card → `/news/<uuid>` renders the hero image, both body paragraphs,
    and the three sidebar cards (Bias Analysis, AI Summary, Sentiment) with
    summary, framing percentages, confidence, framing notes, loaded terms, and
    disclaimer. **No** Related Stories section.
13. Check the dev-server terminal: no Supabase errors, no `next/image` host
    warnings.
14. **Failure path**: comment out `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`,
    restart `npm run dev`, load `/` → a clear error naming the missing variable,
    with no key value in the message. Restore it afterwards.
15. **Cleanup (optional)**:

```sql
delete from public.articles
where url = 'https://www.reuters.com/world/skew-smoke-test-1';
-- article_analyses cascades
```

16. Re-run `npm run typecheck && npm run lint && npm run build` → all pass.
