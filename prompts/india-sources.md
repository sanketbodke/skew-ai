# Switch SKEW to Indian news sources

## Goal

Make SKEW an India news site: scrape and analyze Indian publishers only.

Three parts:

1. Replace the active sources with Indian publishers (AGENTS.md §7 — sources
   live in Supabase, never hardcoded).
2. Add `HOST_RULES` for the new hosts so §12 candidate filtering and §13 body
   extraction work for them.
3. Clear the 37 existing US/UK articles and their analyses so the feed is
   India-only.

**In scope:** `sources` rows, `HOST_RULES`, a one-off reset of `articles` /
`article_analyses`, and a first scrape + analysis run.

**Out of scope:** §20 pgvector, §18 scheduler/cron, UI changes, and any change
to the scrape or analysis engines themselves — the point of the host-rules seam
is that neither needs touching.

## Decisions and assumptions

### Publishers: three, not five — and why

Homepage article links were probed for real, through Oxylabs with
`render: true`, rather than assumed from memory. Results:

| Publisher | Article links on homepage? | Verified article URL shape |
| --- | --- | --- |
| Times of India | yes | `/world/us/<slug>/articleshow/132786790.cms` |
| Indian Express | yes | `/article/india/<slug>-10813701/` |
| NDTV | yes (needs render; direct fetch 403s) | `/india-news/<slug>-11856843` |
| The Hindu | **no** | — |
| Hindustan Times | **no** | — |

The Hindu and Hindustan Times return only section and topic links
(`/news/national/`, `/cities/delhi-news`) even after JavaScript rendering — 252
and 251 internal paths respectively, not one of them an article. Their story
cards are injected after the render snapshot. Adding them would cost two Oxylabs
requests per run and reliably return zero candidates, so they are **deliberately
excluded**. Revisit with a source-specific strategy (their RSS feeds, or a
section-page entry point) if wanted later; that is a separate task.

### Everything else

1. **Old sources are deactivated, not deleted.** §8 scrapes only `active = true`
   rows, so `active = false` fully achieves "India only" and is reversible with
   one UPDATE. Deleting them would cascade to their articles, and the article
   deletion below should be explicit rather than a side effect of a foreign key.
2. **The 37 existing articles and analyses are deleted.** This was chosen
   explicitly, with the trade-off stated: it is irreversible and it discards
   analysis already paid for. §10's append-only rule governs *scraping* — it
   forbids a scrape deleting or resetting articles — and this is a deliberate
   one-off admin reset, not scrape behaviour. **A JSON backup is written first**
   so the decision stays recoverable; nothing about that changes the outcome, it
   just means a mistake is not permanent.
3. **Deletion order is analyses, then articles.** `article_analyses.article_id`
   is `on delete cascade`, so deleting articles alone would work, but doing it
   explicitly keeps the counts verifiable at each step.
4. **URL patterns come from observed URLs only.** Each pattern below matches at
   least one URL actually seen on that publisher's homepage. Where a shape was
   not observed, no pattern is written for it.
5. **No engine changes.** `HOST_RULES` is keyed by registered domain and looked
   up from the source's stored `listing_url`, which is exactly the seam for this.
   `lib/pipeline/scrape.ts`, `lib/scraping/article.ts` and the analysis pipeline
   are untouched.
6. **Reuse the existing analysis pipeline as-is.** The framing prompt judges from
   article text and is explicitly told not to infer from the publication — it
   carries no US-centric assumptions, and left/center/right applies to Indian
   politics as a coarse framing axis. Worth reviewing the first results, but not
   worth changing blind.

## Existing code inspected

- `lib/scraping/candidate-url.ts:66-126` — `HostRules`, `GENERIC_RULES`, and the
  five current host entries; `registeredHost` strips `www.`, so
  `timesofindia.indiatimes.com` is keyed by its full host (it is a subdomain of
  `indiatimes.com`, not a `www.` prefix).
- `lib/scraping/candidate-url.ts:30-56` — the shared non-article reject list.
- `lib/scraping/article.ts` — body extraction via `bodySelectors`, then defaults.
- `lib/pipeline/scrape.ts:45` — `MIN_CANDIDATES_BEFORE_RENDER = 5` triggers the
  rendered retry, which NDTV needs.
- `supabase/schema.sql:35-47,60-82` — `articles`, `article_analyses`, and the
  `on delete cascade` between them.
- Live `sources` table: BBC, Fox News, NPR, Reuters, The Guardian — all active,
  all `parser_strategy = null` (generic).

## Files likely to change / add

| File | Change |
| --- | --- |
| `lib/scraping/candidate-url.ts` | Add three `HOST_RULES` entries. |
| `supabase/seed.sql` | Replace the seeded sources with the Indian set, keeping the file the record of intended source state. |
| `scripts/switch-to-india.ts` (new) | One-off: back up, delete articles + analyses, deactivate old sources, insert new ones. |

## Implementation requirements

### `lib/scraping/candidate-url.ts`

Add, each with a comment naming a real observed URL:

- **`timesofindia.indiatimes.com`**
  - `articlePatterns`: `/\/articleshow\/\d+\.cms$/`
  - `extraRejectPatterns`: `/\/liveblog\//`, `/\/(videos|photos|web-stories|toiads_prebid)\//`
    — `…/liveblog/132781111.cms` was on the homepage and is not an article.
  - `bodySelectors`: `._s30J`, `[data-articlebody]`, `article`
- **`indianexpress.com`**
  - `articlePatterns`: `/^\/article\/[a-z0-9-]+(\/[a-z0-9-]+)?\/[a-z0-9-]+-\d{6,}\/?$/`
  - `extraRejectPatterns`: `/^\/(section|about|profile|videos|photos|web-stories)(\/|$)/`
  - `bodySelectors`: `.story_details`, `#pcl-full-content`, `article`
- **`ndtv.com`**
  - `articlePatterns`: `/^\/[a-z0-9-]+\/[a-z0-9-]+-\d{7,}\/?$/`
  - `extraRejectPatterns`: `/^\/(video|videos|live-tv|photos|web-stories|education|cricket)(\/|$)/`
  - `bodySelectors`: `.Art-exp_cn`, `[itemprop="articleBody"]`, `article`

Body selectors are best-effort per host; the existing fallback chain ends in
`article`/`main`, so a wrong guess degrades to the generic path rather than
failing. Verify against a real scraped article and correct if the body comes out
thin.

### `scripts/switch-to-india.ts`

Ordered, each step printing a count:

1. Write every `articles` row joined to its `article_analyses` row to
   `backups/articles-<n>-rows.json`. **Abort if this write fails** — no deletion
   without a backup on disk.
2. Delete all `article_analyses`, then all `articles`. Print both counts.
3. Set `active = false` on every existing source.
4. Upsert the three Indian sources on `listing_url`, `active = true`.
5. Print the resulting source list.

Idempotent: re-running with an empty `articles` table deletes nothing and
re-upserts the same three sources.

### `supabase/seed.sql`

Replace the seeded source rows with the Indian set so a fresh database comes up
India-only. Keep the existing insert style and the `on conflict` clause.

## Security requirements

- The script uses the service-role key from `.env.local` and is run from a
  terminal; it adds no HTTP route and is not reachable from a browser (§21).
- No credential in any log line or in the backup file.
- The backup contains only public article content already stored in Supabase.
- `backups/` must be gitignored — it holds a full copy of the article table.

## Acceptance criteria

1. `sources` contains exactly three active rows — Times of India, Indian
   Express, NDTV — and the five previous sources with `active = false`.
2. The backup file exists and contains 37 articles with their analyses **before**
   any delete runs.
3. `articles` and `article_analyses` are empty after the reset.
4. `POST /api/scrape` returns candidates from all three sources and inserts
   articles; `candidatesRejected` is not 100% for any source.
5. Inserted URLs match the observed shapes — `.cms` articleshow ids, Indian
   Express `-<digits>/`, NDTV `-<7+ digits>`.
6. No liveblog, video, photo-gallery, or section page is stored as an article.
7. `POST /api/analyze` analyzes the new articles with the same integrity
   guarantees as before (percentages sum to 100, `bias_score` derived).
8. The home feed shows only Indian articles, with working images.
9. `npm run typecheck`, `npm run lint`, `npm run build` pass.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build`

## Manual test steps

1. Reset and switch sources:

   ```bash
   node --conditions=react-server scripts/switch-to-india.ts
   ```

   Confirm the backup path is printed and the three new sources are listed.

2. Confirm the source list over HTTP:

   ```bash
   curl -s http://localhost:3001/api/sources | jq '.[] | {name, active}'
   ```

3. Scrape, starting small so a bad pattern costs little:

   ```bash
   export SKEW_ADMIN_SECRET="$(grep '^SKEW_ADMIN_SECRET=' .env.local | cut -d= -f2-)"
   curl -s -X POST http://localhost:3001/api/scrape \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"limitPerSource":3}' | jq
   ```

   Watch the dev-server terminal (§17). Check `rejectionReasons` — a source
   rejecting everything means its `articlePatterns` are wrong.

4. Inspect what was stored before analyzing:

   ```sql
   select s.name, a.title, a.url
   from articles a join sources s on s.id = a.source_id
   order by a.scraped_at desc;
   ```

   Every URL must be a real article, not a section or liveblog page.

5. Analyze:

   ```bash
   curl -s -X POST http://localhost:3001/api/analyze \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -H "Content-Type: application/json" -d '{}' | jq
   ```

6. Open `/` and confirm Indian articles with working images and framing meters.
