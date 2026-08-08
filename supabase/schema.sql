-- SKEW — canonical database schema (AGENTS.md §7).
--
-- Supabase is the source of truth for app data. This file is the full desired
-- state, not a migration: it is idempotent and safe to run again after edits.
-- Apply it in Supabase Dashboard → SQL Editor → New query → Run.
--
-- Keep this file, `lib/supabase/types.ts`, and the AGENTS.md §7 field list in
-- sync. Changing a column here means changing the type there in the same commit.

create extension if not exists pgcrypto;  -- gen_random_uuid()

-- AGENTS.md §20. Supabase installs pgvector into the `extensions` schema, which
-- is why every reference below is written `extensions.vector` rather than bare
-- `vector` — the RPC at the bottom pins an empty search_path and would not
-- resolve an unqualified type. If this errors, check where it actually landed:
--   select extnamespace::regnamespace from pg_extension where extname = 'vector';
create extension if not exists vector with schema extensions;


-- ---------------------------------------------------------------------------
-- sources — scrape targets. Homepage entry pages only (§9); never sub-endpoints.
-- ---------------------------------------------------------------------------
create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  listing_url text not null unique,       -- homepage entry page only (§9)
  parser_strategy text,                   -- null = generic extraction (§11)
  active boolean not null default true,   -- only active sources are scraped (§8)
  logo_url text,
  created_at timestamptz not null default now()
);


-- ---------------------------------------------------------------------------
-- articles — append-only (§10). Never deleted or reset by a scrape.
-- `url` is the primary dedupe key, `canonical_url` the secondary one.
-- ---------------------------------------------------------------------------
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources(id) on delete cascade,
  url text not null unique,               -- original URL, dedupe key (§10)
  canonical_url text unique,              -- second dedupe key; nullable
  title text not null,
  image_url text not null,                -- required before saving (§13)
  published_at timestamptz not null,      -- required before saving (§13)
  raw_text text not null,                 -- cleaned body (§13); no empty default
  scraped_at timestamptz not null default now(),
  analyzed_at timestamptz,                -- null until analysis is saved (§19)
  created_at timestamptz not null default now()
);

create index if not exists articles_source_id_idx on public.articles(source_id);
create index if not exists articles_published_at_idx on public.articles(published_at desc);
-- Supports the §19 pending-analysis scan.
create index if not exists articles_analyzed_at_idx on public.articles(analyzed_at);


-- ---------------------------------------------------------------------------
-- article_analyses — one row per article (§19).
-- The unique `article_id` is what makes the §19 pending-analysis LEFT JOIN and
-- the §20 embedding backfill correct.
-- ---------------------------------------------------------------------------
create table if not exists public.article_analyses (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null unique references public.articles(id) on delete cascade,
  summary text not null,
  sentiment_score real not null check (sentiment_score between -1 and 1),
  sentiment_label text not null check (sentiment_label in ('positive', 'neutral', 'negative')),
  -- Derived as (right_percentage − left_percentage) / 100 (§7).
  bias_score real not null check (bias_score between -1 and 1),
  bias_label text not null check (bias_label in ('left', 'center', 'right', 'mixed', 'unclear')),
  left_percentage int not null check (left_percentage between 0 and 100),
  center_percentage int not null check (center_percentage between 0 and 100),
  right_percentage int not null check (right_percentage between 0 and 100),
  confidence real not null check (confidence between 0 and 1),
  framing_notes text not null,
  loaded_terms text[] not null default '{}',
  disclaimer text not null,
  model text not null,
  created_at timestamptz not null default now(),
  -- §19: "The three percentages must add up to 100." Enforced here as well as in
  -- the Zod validation, so bad AI output can never be stored.
  constraint article_analyses_percentages_sum
    check (left_percentage + center_percentage + right_percentage = 100)
);

-- Topic vocabulary. Mirrors `lib/news/topics.ts` exactly — the two files must be
-- changed together, or an analysis carrying an unknown slug is rejected at
-- insert time, mid-run.
--
-- `default '{}'` rather than NOT NULL with no default because every analysis
-- written before this column existed needs a value. An empty array is also the
-- marker the pipeline's topic backfill pass looks for, in the same way a null
-- embedding marks a row for the §20 backfill: §19's pending check matches
-- articles with *no* analysis row, so it will never pick these up on its own.
alter table public.article_analyses
  add column if not exists topics text[] not null default '{}';

alter table public.article_analyses
  drop constraint if exists article_analyses_topics_vocabulary;
alter table public.article_analyses
  add constraint article_analyses_topics_vocabulary check (
    topics <@ array[
      'politics','business-markets','technology','artificial-intelligence',
      'sports','health','science','climate-environment','world',
      'crime-justice','entertainment','education'
    ]::text[]
  );

-- GIN, because the only query against this column is the containment test
-- `topics @> array[slug]` in `list_home_articles` below.
create index if not exists article_analyses_topics_idx
  on public.article_analyses using gin (topics);


-- §20. Nullable on purpose: the analysis row is written first and the embedding
-- can legitimately be absent for a moment (or fail), which is precisely what the
-- pipeline's backfill pass looks for. `articles.analyzed_at` stays null until
-- this column is filled, so a half-written analysis never reaches the site.
alter table public.article_analyses
  add column if not exists embedding extensions.vector(1536);

-- §20's IVFFlat cosine index.
--
-- `lists = 10`, not the docs' stock 100, and `ivfflat.probes = 10` pinned on the
-- function below. IVFFlat is approximate: it scans `probes` of `lists` cells, so
-- a corpus of a few dozen articles spread over 100 cells would have most cells
-- empty and a one-probe query would return a short, quietly wrong neighbour list.
-- With probes = lists the search is exact, which is the right trade at this size.
--
-- As the corpus grows: raise `lists` toward rows/1000 (reindex to rebuild the
-- cell centroids on the fuller data), then lower `probes` below `lists` so the
-- index actually earns its keep. Recall drops as that gap widens.
create index if not exists article_analyses_embedding_idx
  on public.article_analyses
  using ivfflat (embedding extensions.vector_cosine_ops)
  with (lists = 10);


-- ---------------------------------------------------------------------------
-- match_related_articles — §20's related-articles read.
--
-- This exists as a function because PostgREST cannot express `order by
-- embedding <=> $1`; there is no supabase-js equivalent of a distance operator,
-- so the ordering has to live in SQL. The app calls it with `.rpc()`.
--
-- Returns flat columns rather than PostgREST's nested embed shape — a
-- set-returning function cannot produce one — so `lib/supabase/mappers.ts` has a
-- dedicated row type and mapper for this result.
--
-- SECURITY INVOKER with an empty search_path, matching `set_updated_at` below:
-- a SECURITY DEFINER function would bypass RLS, and an unpinned search_path is
-- flagged by the Supabase advisors. The empty path is why the tables are
-- schema-qualified and the distance operator is spelled `operator(extensions.<=>)`
-- — bare `<=>` would not resolve.
-- ---------------------------------------------------------------------------
create or replace function public.match_related_articles(
  p_article_id uuid,
  p_embedding extensions.vector(1536),
  p_limit int default 5
)
returns table (
  id uuid,
  title text,
  url text,
  image_url text,
  published_at timestamptz,
  source_id uuid,
  source_name text,
  sentiment_score real,
  sentiment_label text,
  bias_label text,
  left_percentage int,
  center_percentage int,
  right_percentage int,
  confidence real,
  similarity real
)
language sql
stable
security invoker
set search_path = ''
set ivfflat.probes = 10
as $$
  select
    a.id,
    a.title,
    a.url,
    a.image_url,
    a.published_at,
    s.id,
    s.name,
    an.sentiment_score,
    an.sentiment_label,
    an.bias_label,
    an.left_percentage,
    an.center_percentage,
    an.right_percentage,
    an.confidence,
    (1 - (an.embedding operator(extensions.<=>) p_embedding))::real
  from public.article_analyses an
  join public.articles a on a.id = an.article_id
  join public.sources s on s.id = a.source_id
  where an.embedding is not null
    -- Same rule as the home grid: nothing reaches the site before it is analyzed.
    and a.analyzed_at is not null
    and a.id <> p_article_id
  order by an.embedding operator(extensions.<=>) p_embedding
  limit p_limit;
$$;


-- ---------------------------------------------------------------------------
-- list_home_articles — the home feed, optionally filtered to one topic.
--
-- This exists as a function for the same reason `match_related_articles` does:
-- the filter is on a joined table's column, and AGENTS.md §21 rules out
-- `.eq('article_analyses.topics', …)` because supabase-js generates broken
-- PostgREST SQL for foreign-column filters.
--
-- Querying from `article_analyses` instead would put `topics` on the owning
-- table, but it would move the `published_at` ordering and the `analyzed_at`
-- filter onto the embed — the same problem, one table over. So the filter,
-- ordering, and limit all live here, in SQL, where they can be expressed once
-- and correctly.
--
-- `p_topic` null means no filter, which is the unfiltered home feed. That keeps
-- both views on one code path rather than leaving the default feed on a separate
-- PostgREST query that could drift.
--
-- Returns flat columns, like `match_related_articles`, so `lib/supabase/mappers.ts`
-- has a matching row type and mapper.
--
-- SECURITY INVOKER with an empty search_path, matching the other functions here:
-- a SECURITY DEFINER function would bypass RLS, and an unpinned search_path is
-- flagged by the Supabase advisors.
-- ---------------------------------------------------------------------------
create or replace function public.list_home_articles(
  p_topic text default null,
  p_limit int default 12
)
returns table (
  id uuid,
  title text,
  url text,
  image_url text,
  published_at timestamptz,
  source_id uuid,
  source_name text,
  sentiment_score real,
  sentiment_label text,
  bias_label text,
  left_percentage int,
  center_percentage int,
  right_percentage int,
  confidence real
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    a.id,
    a.title,
    a.url,
    a.image_url,
    a.published_at,
    s.id,
    s.name,
    an.sentiment_score,
    an.sentiment_label,
    an.bias_label,
    an.left_percentage,
    an.center_percentage,
    an.right_percentage,
    an.confidence
  from public.articles a
  join public.article_analyses an on an.article_id = a.id
  join public.sources s on s.id = a.source_id
  -- Same rule as everywhere else: nothing reaches the site before it is analyzed.
  where a.analyzed_at is not null
    and (p_topic is null or an.topics @> array[p_topic])
  order by a.published_at desc
  limit p_limit;
$$;


-- ---------------------------------------------------------------------------
-- logs — pipeline run records (§7). `stage` is the pipeline that emitted the
-- entry: 'scrape' | 'analyze' | 'schedule' | 'cron'.
-- ---------------------------------------------------------------------------
create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'info' check (level in ('debug', 'info', 'warn', 'error')),
  stage text not null,
  event text not null,
  message text,
  context jsonb,
  source_id uuid references public.sources(id) on delete set null,
  article_id uuid references public.articles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists logs_created_at_idx on public.logs(created_at desc);


-- ---------------------------------------------------------------------------
-- oxylabs_schedules — one hourly Oxylabs schedule per active source (§18).
--
-- `schedule_id` is TEXT, not bigint: Oxylabs ids are 64-bit and exceed
-- Number.MAX_SAFE_INTEGER, so JSON.parse silently corrupts them (§18). They are
-- read out of the raw HTTP response text and stored verbatim as strings.
-- ---------------------------------------------------------------------------
create table if not exists public.oxylabs_schedules (
  id uuid primary key default gen_random_uuid(),
  schedule_id text not null unique,
  source_id uuid not null unique references public.sources(id) on delete cascade,
  cron text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- ---------------------------------------------------------------------------
-- oxylabs_schedule_runs — per-run job results (§18). `run_id` / `job_id` are
-- TEXT for the same precision reason as `schedule_id`.
--
-- `processed` is what stops one completed run being turned into articles twice.
-- ---------------------------------------------------------------------------
create table if not exists public.oxylabs_schedule_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id text not null references public.oxylabs_schedules(schedule_id) on delete cascade,
  run_id text not null,
  job_id text,
  result_status text,                     -- Oxylabs: done | pending | faulted
  processed boolean not null default false,
  created_at timestamptz not null default now(),
  -- `nulls not distinct`: without it a null job_id never collides with itself,
  -- so the same run would be re-inserted on every poll.
  constraint oxylabs_runs_unique unique nulls not distinct (schedule_id, run_id, job_id)
);

create index if not exists oxylabs_runs_schedule_idx
  on public.oxylabs_schedule_runs(schedule_id, processed);


-- ---------------------------------------------------------------------------
-- updated_at trigger — `oxylabs_schedules` is the only table that tracks it.
--
-- SECURITY INVOKER with a pinned empty search_path: a SECURITY DEFINER function
-- would bypass RLS, and a mutable search_path is flagged by the Supabase
-- advisors (function_search_path_mutable).
-- ---------------------------------------------------------------------------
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


-- ---------------------------------------------------------------------------
-- Access control.
--
-- SKEW has no browser-side Supabase access: every read and write runs in a
-- server module through the service-role client, which bypasses RLS by design.
--
-- Two layers, both required:
--   1. RLS enabled with no policies  → no row is visible to anon/authenticated.
--   2. Grants revoked                → the Data API refuses the table outright,
--                                      even if the anon key leaks.
--
-- Adding a browser-side read later means adding BOTH a grant and an explicit
-- RLS policy for that table — never just one.
-- ---------------------------------------------------------------------------
alter table public.sources enable row level security;
alter table public.articles enable row level security;
alter table public.article_analyses enable row level security;
alter table public.logs enable row level security;
alter table public.oxylabs_schedules enable row level security;
alter table public.oxylabs_schedule_runs enable row level security;

revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public
  revoke all on tables from anon, authenticated;

grant all on all tables in schema public to service_role;

-- Functions need their own revoke. Postgres grants EXECUTE to PUBLIC on every
-- new function, and `anon`/`authenticated` inherit from PUBLIC — so a function in
-- `public` is a Data API RPC endpoint the moment it is created. SECURITY INVOKER
-- means an anon caller would fail on the table grants above anyway; this is the
-- second layer, the same two-layer posture the tables get.
revoke all on function public.match_related_articles(uuid, extensions.vector, int)
  from anon, authenticated;
grant execute on function public.match_related_articles(uuid, extensions.vector, int)
  to service_role;
