This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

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

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
