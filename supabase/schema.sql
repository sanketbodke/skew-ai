-- SKEW — canonical database schema (AGENTS.md §7).
--
-- Supabase is the source of truth for app data. This file is the full desired
-- state, not a migration: it is idempotent and safe to run again after edits.
-- Apply it in Supabase Dashboard → SQL Editor → New query → Run.
--
-- Keep this file, `lib/supabase/types.ts`, and the AGENTS.md §7 field list in
-- sync. Changing a column here means changing the type there in the same commit.
--
-- Deliberately NOT here yet:
--   * `article_analyses.embedding vector(1536)` and its IVFFlat index — added in
--     AGENTS.md §20, after pgvector is enabled under Database → Extensions.

create extension if not exists pgcrypto;  -- gen_random_uuid()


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
