# SKEW

AI-powered news analysis. SKEW scrapes real articles from configured publishers,
has a model read each one for tone and political framing, stores the result in
Postgres, and presents it as a reader-friendly feed.

Every figure on the site is **AI-estimated from the article's own text** — never
from the publisher's reputation — and is labelled as such. It is an automated
reading, not an objective measure, and it can be wrong.

`AGENTS.md` is the specification this codebase is built against; where this file
and that one disagree, `AGENTS.md` wins.

---

## Features

**Reading**

- **Home feed** — analyzed articles newest first, each card showing source, image,
  date, sentiment, framing label, the left/center/right split, and confidence.
- **Topic filter** — a rail of 12 topics assigned by the model from a closed
  vocabulary. Chips are links, so `/?topic=politics` is shareable and survives a
  reload. A topic with no articles says so rather than disappearing.
- **Article detail** — the full analysis: neutral summary, sentiment, framing
  percentages, confidence, framing notes, loaded terms quoted verbatim from the
  article, the disclaimer, and which model produced it.
- **Related articles** — up to five nearest neighbours by cosine similarity over
  pgvector embeddings. Hidden entirely when the current article has no embedding.
- **Dark mode** — Light / Dark / Auto. "Auto" follows the OS through CSS alone; an
  explicit choice is a cookie the server reads, so the right theme is in the first
  byte of HTML with no flash and no blocking script.
- **Auth** — Clerk gates the article detail pages; the feed is public.

**Pipeline**

- **Scraping** — Oxylabs fetches each active source's homepage, Cheerio extracts
  candidate story links, and non-article URLs (category, tag, author, live, show,
  product, corporate pages) are rejected *before* any detail page is fetched.
- **Validation** — an article is stored only with a real title, body, image, and
  published date; boilerplate, nav, ads, and script dumps are stripped first.
  Storage is append-only and deduped on URL and canonical URL.
- **Analysis** — one structured model call per article, validated with Zod before
  anything is written. Bad output is retried once, then counted and stepped over;
  a single bad article never takes down a run.
- **Backfill passes** — analyses missing an embedding or missing topics are
  repaired on the next run. Both are necessary: the pending-analysis check matches
  articles with *no* analysis row, so a row that exists but is incomplete would
  otherwise never be revisited.
- **Scheduling** — Oxylabs Scheduler scrapes hourly; a cron trigger turns those
  stored results into analyzed articles 15 minutes later. See below.
- **Logs** — every run writes a summary row, with per-batch counts and grouped
  failure reasons on the console while it runs.

---

## Tools

| | Used for |
|---|---|
| [Next.js 16](https://nextjs.org) (App Router, Turbopack) | Framework — RSC pages, route handlers, cron entry point |
| [React 19](https://react.dev) | UI, with `useSyncExternalStore` for theme and clock state |
| [TypeScript](https://www.typescriptlang.org) | Everywhere; `any` is avoided by policy |
| [Tailwind CSS v4](https://tailwindcss.com) | Styling via semantic design tokens, so one `.dark` block themes the site |
| [Clerk](https://clerk.com) | Authentication and the account menu |
| [Supabase](https://supabase.com) (Postgres) | Source of truth for sources, articles, analyses, logs, schedules |
| [pgvector](https://github.com/pgvector/pgvector) | 1536-dim embeddings + IVFFlat cosine index behind Related Articles |
| [Oxylabs Web Scraper API](https://oxylabs.io) + Scheduler | Fetching homepages and article pages; hourly scheduled runs |
| [Cheerio](https://cheerio.js.org) | Server-side HTML parsing and link/article extraction |
| [Vercel AI SDK 7](https://ai-sdk.dev) | Model calls with schema-enforced structured output |
| [Groq](https://groq.com) — `openai/gpt-oss-120b` | Article analysis and topic classification |
| [Google Gemini](https://ai.google.dev) — `gemini-embedding-2` | Embeddings at 1536 dimensions |
| [Zod 4](https://zod.dev) | Validating model output before it reaches the database |
| [Lucide](https://lucide.dev) | Icons |
| [PostHog](https://posthog.com) | Product analytics and client error capture |
| [Vercel Cron](https://vercel.com/docs/cron-jobs) | Firing the automatic pipeline |

**Provider note.** `AGENTS.md` §6 specifies the OpenAI provider. Analysis runs on
Groq and embeddings on Google instead, because the project's OpenAI account has no
quota and Groq hosts no embedding models. `OPENAI_API_KEY` is currently read by
nothing; restoring OpenAI is a provider swap in `lib/ai/`.

**UI components are hand-written.** `components/ui/` follows shadcn/ui's token
naming (`background` / `foreground` / `muted-foreground` / `border`) so shadcn
components drop in later without remapping, but no component library is installed.

---

## Getting started

Requires Node 20+ and a Supabase project.

```bash
npm install
cp .env.example .env.local   # then fill it in
```

Apply the database schema before the first run — `supabase/schema.sql` is the full
desired state, idempotent, and safe to re-run. Paste it into **Supabase Dashboard →
SQL Editor → New query → Run**. Enable the `vector` extension under **Database →
Extensions** first if it is not already on.

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). The feed is empty until
you scrape and analyze:

```bash
curl -X POST http://localhost:3000/api/scrape \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" -d '{}'

curl -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" -d '{}'
```

Watch the dev-server terminal — scrape and analysis progress is logged there.
Articles reach the site only once `analyzed_at` is set, which happens after both
the analysis and its embedding are stored.

### Scripts

| Command | |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |

### Environment

`.env.example` is the canonical list. Only `NEXT_PUBLIC_*` values may reach the
browser; everything else is server-only, and Supabase's service-role key, the
Oxylabs credentials, the model keys, and `SKEW_ADMIN_SECRET` must never be exposed
to client code. `CRON_SECRET` is injected by Vercel and does **not** belong in
`.env.local`.

---

## API

Every route that starts or mutates work requires the `x-SKEW-admin-secret` header
and answers `401` without it. Read routes are `GET`, action routes are `POST`.

| Route | |
|---|---|
| `POST /api/scrape` | Scrape selected sources on demand |
| `POST /api/analyze` | Analyze + embed everything pending, and run the backfills |
| `POST /api/oxylabs/schedules` | Create/sync the hourly Oxylabs schedules |
| `POST /api/oxylabs/scheduled-results/process` | Turn stored scheduled results into articles |
| `GET /api/sources` | Configured sources |
| `GET /api/oxylabs/schedules` | Stored schedule rows |
| `GET /api/oxylabs/runs` | Per-run job results |
| `GET /api/cron/pipeline` | Internal only — protected by `CRON_SECRET`, not `SKEW_ADMIN_SECRET` |

The cron route is `GET` because Vercel Cron only sends GET requests. It is the one
exception to the rule above.

---

## Automatic pipeline (AGENTS.md §18)

Scraping and analysis run without anyone touching a terminal. Two **independent**
one-time setups make that work — neither one triggers the other, and the pipeline
is only fully automatic once both are done.

### 1. Create the Oxylabs schedules

Tells Oxylabs to scrape every active source homepage hourly and store the results.

```bash
curl -X POST https://<your-domain>/api/oxylabs/schedules \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"
```

Run once per source set. It is idempotent — re-running skips sources that already
have an active schedule, deactivates schedules whose source was switched off, and
deactivates any orphaned Oxylabs schedule with no row in `oxylabs_schedules`
(orphans keep running hourly and keep billing).

### 2. Set up the pipeline trigger

Turns those stored results into analyzed articles by calling
`GET /api/cron/pipeline`, which processes scheduled results and then runs AI
analysis.

Set `CRON_SECRET` in **Vercel → Settings → Environment Variables** first (a random
string of 16+ characters). Vercel injects it into cron requests automatically —
do **not** add it to `.env.local`.

**`vercel.json` runs this daily, not hourly.** That is not a typo:

> **Hobby accounts are limited to daily cron jobs.** Cron expressions that would
> run more frequently **will fail during deployment.**
> — [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing#hobby-scheduling-limits)

So `15 3 * * *` is what deploys on a free plan, and it acts as a daily safety net.
For true hourly processing, add a free external trigger that GETs the same route
at :15 past every hour:

```
URL:     https://<your-domain>/api/cron/pipeline
Method:  GET
Header:  Authorization: Bearer <CRON_SECRET>
Cron:    15 * * * *
```

Any scheduler works — [cron-job.org](https://cron-job.org) or a GitHub Actions
`schedule:` workflow. The route is identical either way; only the caller differs.

**On Vercel Pro**, delete the external trigger and change `vercel.json` to
`"schedule": "15 * * * *"`. Nothing else changes.

The 15-minute offset is deliberate: Oxylabs runs its jobs at the top of the hour,
and this gives them time to finish before we ask for results.

### Running any of it manually

```bash
# Process stored Oxylabs results into articles
curl -X POST https://<your-domain>/api/oxylabs/scheduled-results/process \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"

# Analyze + embed everything pending
curl -X POST https://<your-domain>/api/analyze \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"

# Inspect state
curl https://<your-domain>/api/oxylabs/schedules -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"
curl https://<your-domain>/api/oxylabs/runs      -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET"
```

Articles only appear on the site once `analyzed_at` is set, which happens after
both the analysis and its embedding are stored.

## Deploy

Deploy on [Vercel](https://vercel.com/new). Set every variable from `.env.example`
in **Settings → Environment Variables**, plus `CRON_SECRET`.

`supabase/schema.sql` is **not** applied by the deploy. Point a new environment at
a different Supabase project and you must run that file against it first, or the
home page will fail with `Could not find the function public.list_home_articles`.
