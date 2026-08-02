# Oxylabs Scraping Pipeline (manual scrape-to-insert)

## Goal

Implement SKEW's **manual scraping pipeline** — the `POST /api/scrape` action
route and the layered scrape-to-insert engine behind it (AGENTS.md §9 + §16). On
demand, it:

1. Loads selected active sources from Supabase (all active by default; §8).
2. Fetches each source's **homepage HTML live through Oxylabs** (`universal`
   source, Realtime endpoint).
3. Extracts visible story-card links from the homepage only (§11).
4. Rejects non-article URLs via the **non-article reject list** and
   source-specific URL checks (§9/§11/§12).
5. Normalizes + dedupes candidates, then skips URLs already in Supabase via the
   **URL existence check** (≤15 per `.in()`; §9).
6. Scrapes each surviving candidate's **article detail page** through Oxylabs.
7. Validates + cleans each detail page against the **article content gate** (§13).
8. Inserts only valid articles, **append-only** (§10) — never a
   homepage/listing/category page.
9. Emits **run logging** during the run + a final summary object, returned in the
   API response and written to `logs`.

**In scope:** the manual scraping engine + `POST /api/scrape` + supporting
parsing/scraping/pipeline modules + `GET /api/sources` (read route used to
inspect sources per §8) + Cheerio dependency + `.env.example` update.

**Out of scope (separate tasks, do not build):** Oxylabs Scheduler (§18), AI
analysis / `POST /api/analyze` (§19), pgvector / Related Articles (§20), Vercel
Cron (§18). The pipeline modules are written so the scheduler task (§18) can
reuse the exact same extract → filter → dedupe → detail-scrape → validate →
clean → insert → log logic, differing only in where the homepage HTML comes from.

## Deltas from the reference draft

This prompt follows the reference draft's scope, module layout, and naming. Where
it differs, it is because the draft describes a repo state that no longer holds,
or because of a decision already made in this conversation.

**Corrected — five claims in the draft that do not match the current repo**
(each verified before writing this):

- **Next is 16.2.12, not 16.2.10** (`package.json`). The route-handler doc read
  is the 16.2.12 copy in `node_modules/next/dist/docs/`.
- **The skill directory is `.agents/skills/web-scraper-api/`, not
  `.agents/skills/oxylabs-web-scraper/`.** Same skill, different folder name;
  the draft's path does not exist.
- **`proxy.ts` has no `isProtectedRoute` and no `/news/(.*)` matcher.** It is a
  bare `clerkMiddleware()` — `createRouteMatcher` is deprecated in Clerk v7, so
  `/news/[id]` gates itself inside the page. The draft's *conclusion* still
  holds and is even simpler: Clerk gates nothing, so `/api/scrape` is reachable
  without a session and the admin secret is the only gate (§15).
- **`.env.example` already contains `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, and
  `SKEW_ADMIN_SECRET`.** Nothing to add — the only edit is dropping the "not yet
  wired up" note from the Oxylabs block.
- **`lib/supabase/mappers.ts` has no `splitParagraphs`.** The equivalent is
  `splitIntoBlocks` in `lib/format.ts:36`, which splits on blank lines. The
  draft's requirement is unchanged: join cleaned paragraphs with `\n\n` so the
  existing renderer blocks them correctly.

**Carried over from an earlier decision in this conversation — adaptive
rendering.** The draft sends `render: "html"` on every request. Asked directly
about the cost trade-off, you chose **adaptive**: fetch plain first, and re-fetch
a page **once** with `render: "html"` only when a homepage yields fewer than 5
candidates, or an article fails the content gate for a render-fixable reason
(missing body / image / date). Structural rejections (bad URL shape, generic
title, canonical points at a listing page) are never retried — rendering cannot
change them. That decision stands; everything else about the Oxylabs client
follows the draft.

**Adopted from the draft** — the `lib/scraping/*` + `lib/pipeline/*` split; the
function and constant names (`fetchHtml`, `extractCandidateLinks`,
`NON_ARTICLE_PATTERNS`, `isRejectedUrl`, `isLikelyArticleUrl`, `normalizeUrl`,
`parseArticle`, `runManualScrape`, `articleUrlsExist`, `insertArticle`); the
`{ sources?, limitPerSource? }` body shape; **per-host** URL heuristics rather
than a stored `parser_strategy` key (so `supabase/seed.sql` needs no change);
**no Zod** (body validation is hand-written; Zod arrives with AI-output
validation in §19); the `scrape.summary` log event; and no `GET /api/logs` in
this task.

## Skills read

- **`.agents/skills/web-scraper-api/SKILL.md`** + `examples.md` + `sources.md`
  (the draft's `oxylabs-web-scraper` path — same skill) → HTTP Basic Auth with
  `OXY_WSA_USERNAME:OXY_WSA_PASSWORD`; **Realtime endpoint**
  `POST https://realtime.oxylabs.io/v1/queries` for synchronous manual scraping;
  `source: "universal"` + `url` for arbitrary pages; `render: "html"` for
  JS-heavy pages; response shape `{ results: [{ content, status_code, url }] }`
  where `content` is raw HTML when `parse` is off; *"set client timeouts near 180
  seconds for rendered Realtime requests"*; 401/403/429 error handling. The 40+
  named sources in `sources.md` are e-commerce/search targets — none apply to
  news, so `universal` is correct and `parse: true` is deliberately not sent.
- **`.agents/skills/supabase/SKILL.md`** → service-role server-only client
  already exists; RLS-on / no-policies model; **joined-table filter gotcha**
  (never `.eq('foreignTable.col', v)`); verify writes after implementing; pin
  packages + commit lockfile; *recover from errors, don't loop* — applied to the
  render retry, which fires **once** and never in a loop.
- **`https://supabase.com/changelog.md`** (fetched per the skill's first
  principle, not recalled). Nothing in it affects this task: *2026-07-22*
  extension version pinning (no `create extension` here), *2026-07-10*
  supabase-js requiring TS 5.0+ (we are on TS 5), *2026-07-23* Management API
  logs endpoint, *2026-07-17* self-hosted Envoy, *2026-07-14* realtime schema
  lockdown — none applicable.
- **AGENTS.md** §5 (layer separation), §7 (article fields required before
  saving), §8 (source selection), §9 (canonical pipeline + shared rules), §10
  (append-only storage), §11 (homepage link extraction), §12 (candidate URL
  filtering), §13 (validation + cleanup), §14 (POST for scraping), §15 (admin
  secret header), §16 (manual scraping behavior), §17 (curl test steps), §21
  (server-only secrets, env table), §22 (checks).
- **`node_modules/next/dist/docs/`** (Next **16.2.12**), verified not recalled:
  - `01-app/01-getting-started/15-route-handlers.md` → App Router `route.ts`
    handlers export `POST`/`GET`; Web `Request` / `Response.json()`; Route
    Handlers are **not cached by default**, and POST is never cached. This
    project does not enable Cache Components, so no `use cache`.
  - `01-app/03-api-reference/03-file-conventions/02-route-segment-config/maxDuration.md`
    → `export const maxDuration = <seconds>` declares a long-running route's
    limit to the deploy platform.

## Existing code inspected

- **Data layer already built** (`prompts/supabase-database-and-data-access.md`):
  `supabase/schema.sql` (6 tables incl. `articles` with `url` unique dedupe key,
  `canonical_url` unique nullable, `image_url` / `published_at` / `raw_text` NOT
  NULL, `analyzed_at` nullable), `lib/supabase/server.ts`
  (`createServiceClient()`, server-only, service-role),
  `lib/supabase/types.ts` (`Article`, `ArticleInsert`, `Source`, `LogInsert`),
  `lib/supabase/queries/{sources,articles,logs}.ts`, `lib/supabase/mappers.ts`.
  **No schema change and no `types.ts` change is needed by this task** — every
  column the scraper writes already exists.
- `lib/supabase/queries/sources.ts` → `getActiveSources()`, `getAllSources()`
  already exist — reuse for source selection.
- `lib/supabase/queries/logs.ts` → `createLog(entry)` (logs its own failure and
  returns `false`, never throws), `getRecentLogs(limit)` already exist — reuse
  `createLog` for the DB run log. This task is their first consumer.
- `lib/supabase/queries/articles.ts` → read-only today (`getHomeArticles`,
  `getArticleDetailById`, `getRelatedArticles` stub). No insert function exists.
- `lib/format.ts` → `splitIntoBlocks(text)` splits stored text on blank lines;
  `components/news/article-body.tsx` renders `raw_text` through it. So cleaned
  paragraphs must be joined with `\n\n`.
- `supabase/seed.sql` → 5 active sources seeded. **Live Supabase check via a
  service-role REST read (§8): Reuters `https://www.reuters.com/`, NPR
  `https://www.npr.org/`, Fox News `https://www.foxnews.com/`, BBC
  `https://www.bbc.com/news`, The Guardian `https://www.theguardian.com/us` —
  all `active = true`, all `parser_strategy = null`** → generic homepage
  extraction + per-host URL heuristics. `articles` currently holds **one** demo
  row (`https://example.invalid/skew-demo-rates-hold`).
- `proxy.ts` → bare `clerkMiddleware()`; the matcher runs on `/(api|trpc)(.*)`
  but the middleware gates nothing, so `/api/scrape` is reachable without a Clerk
  session and guards itself with the admin secret (§15).
- `package.json` → Next **16.2.12**, React 19.2.4, TS 5,
  `@supabase/supabase-js` 2.111.0 pinned exact, `server-only` 0.0.1. **No
  `cheerio`, no `zod`.** This task needs **cheerio** only. Node v26.3.0.
- `.env.example` → already lists `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`,
  `SKEW_ADMIN_SECRET` under a "not yet wired up" heading.
- `.env.local` → has `OXY_WSA_USERNAME` and `OXY_WSA_PASSWORD`. **Bug to fix:**
  the admin secret is defined as `X-SKEW-admin-secret=…`, but §15/§21 require the
  *variable* `SKEW_ADMIN_SECRET` (only the *header* is `x-SKEW-admin-secret`). It
  is also not a valid shell identifier. Rename it, keeping the value.
- `app/` → no `app/api/` directory, no `lib/scraping/`, no `lib/pipeline/`.
- `app/(site)/page.tsx` → reads only analyzed articles, so scraped-but-unanalyzed
  rows correctly stay invisible until §19.
- `next.config.ts` → `remotePatterns` is already a `https://**` wildcard with a
  comment to narrow it once scraping reveals the real CDNs. Leave it; narrowing
  is a follow-up once we have data.

## Decisions / assumptions

- **Scope = manual scraping only.** Live homepage fetch via Oxylabs Realtime.
  Scheduler/analysis/cron are later tasks; the engine is structured so §18
  reuses it (pass-in HTML vs. live-fetch HTML) — see "Scheduler seam" below.
- **Oxylabs client** (`lib/scraping/oxylabs.ts`, server-only): one
  `fetchHtml(url, options?)` helper →
  `POST https://realtime.oxylabs.io/v1/queries` with Basic Auth from
  `OXY_WSA_USERNAME` / `OXY_WSA_PASSWORD`, body `{ source: "universal", url }`
  plus `render: "html"` **only when `options.render` is set** (adaptive — see
  Deltas), `AbortController` timeout 180 s rendered / 90 s plain. Returns
  `{ html, statusCode, finalUrl, rendered }` from `results[0]`. Throws a typed
  `OxylabsError` on non-200 / empty content / auth failure. **No credentials ever
  reach the browser, a response body, or a log line.**
- **Layer separation (§5):** distinct modules — Oxylabs calls
  (`lib/scraping/oxylabs.ts`), homepage link extraction
  (`lib/scraping/extract.ts`), candidate URL filtering
  (`lib/scraping/candidate-url.ts`, incl. the non-article reject list), article
  detail parsing + cleanup (`lib/scraping/article.ts`), orchestration + logging
  (`lib/pipeline/scrape.ts`). The route handler stays thin (§5: "thin route
  handlers only") — no parsing and no SQL inside a `route.ts`.
- **Scheduler seam (§9/§18):** the per-source pipeline takes its homepage HTML as
  an argument, not by calling Oxylabs itself. `runManualScrape` supplies a live
  `fetchHtml` provider; §18 will supply completed Oxylabs job HTML. Detail pages
  are fetched live in both modes. **§18 must not need to duplicate any pipeline
  logic** — this is the most important structural requirement here.
- **Non-article reject list (§9)** lives in exactly one place: a
  `NON_ARTICLE_PATTERNS` constant in `lib/scraping/candidate-url.ts`, matched
  against URL path segments (category/section, topic/tag, author, search,
  nav/menu/footer, show/program/podcast, live, game, product/review/shopping,
  corporate/support, newsletter/subscription, video-only). Referenced, never
  duplicated — §9 says the list changes here only.
- **Candidate URL check (§12):** keep a URL only if same-host as the source, not
  the homepage, not a reject-list path, and it looks like a real article —
  numeric article IDs, date-based paths (`/2026/07/…`), or long multi-word slugs.
  Per-host heuristics for the 5 seeded hosts, keyed off the host of the source's
  **stored** `listing_url` (so no source URL is hardcoded in scraping logic, §7):
  - **Reuters** — slug ending in a date: `/…/<slug>-YYYY-MM-DD/?$`; reject
    `/authors/`, `/tags/`.
  - **NPR** — `/YYYY/MM/DD/<id>/<slug>`; reject `/sections/<x>` without a date,
    `/programs/`, `/podcasts/`, `/series/`, `/people/`.
  - **Fox News** — `/<section>/<slug>` with ≥3 hyphens in the slug; reject
    `/shows/`, `/video/`, `/category/`, `/person/`, `/games`, `/live-news/`,
    `/radio/`.
  - **BBC** — `/news/articles/<alphanumeric-id>` or legacy
    `/news/<topic>-<7+ digits>`; reject `/sport/`, `/live/`, `/programmes/`,
    `/iplayer/`, `/sounds/`, `/weather/`.
  - **Guardian** — `/<section>/YYYY/<mon>/<dd>/<slug>`; reject `/live/`,
    `/gallery/`, `/video/`, `/audio/`, `/crosswords/`, `/games/`.
  - **Generic fallback** for any host without a rule — ≥2 path segments **and**
    (last segment has ≥4 hyphens, or the path contains `YYYY/MM/DD`, or it ends
    in a ≥6-digit id).

  When uncertain, **reject** (§12: "use the stricter choice").
- **URL existence check (§9):** `articleUrlsExist(urls)` in
  `lib/supabase/queries/articles.ts` chunks input into groups of **≤15** and
  queries per chunk against **both** `url` and `canonical_url`, returning a `Set`
  of existing URLs. Never passes >15 to a single `.in()`. These are single-table
  filters, so §21's joined-filter gotcha does not arise.
- **Article content gate (§13):** a parsed detail page must have an
  article-specific URL + a title that is not a generic/section/show name + an
  `image_url` (og:image → twitter:image → first body `<img>`) + a `published_at`
  (`article:published_time` → JSON-LD `datePublished` → `meta[name=date]` /
  `[itemprop=datePublished]` → `time[datetime]`) + a body passing **either** ≥3
  meaningful paragraphs **or** ≥900 cleaned characters. If extraction yields one
  big blob, split by DOM blocks then sentence boundaries **before** validating —
  §13 forbids rejecting a page merely because paragraph extraction returned one
  paragraph. Reject on missing image/date, a date more than 24 h in the future,
  a generic/section title, or a body that is mostly nav/captions/ads/CSS/scripts.
- **`raw_text` cleanup (§13):** strip `<script>` / `<style>` / `<noscript>`,
  ad / newsletter / subscription / related / most-viewed / load-more /
  social-share blocks, repeated nav labels, inline JS errors, and CSS class
  dumps; drop blocks under 40 chars, all-caps blocks, caption-only blocks
  (`Photo:` / `Image:` / `Credit:`), and blocks that are ≥60 % link text;
  collapse whitespace; join real paragraphs with `\n\n` (which is what
  `splitIntoBlocks` in `lib/format.ts` reads). Saved text must read like one
  article, not a page dump.
- **Canonical URL:** read `<link rel="canonical">` / og:url; reject if it points
  at a listing/category/program/product page (§13) by running it back through
  `isLikelyArticleUrl`. Store both `url` (original) and `canonical_url`; dedupe
  on both (§10).
- **Append-only insert (§10):** insert valid articles one-by-one with
  `analyzed_at` left null; on unique violation (Postgres `23505` on `url` or
  `canonical_url`), skip as a duplicate — never delete, replace, update, or
  upsert an existing row.
- **Source selection (§8/§16):** request body
  `{ sources?: string[] (names or ids), limitPerSource?: number }`. Default =
  all active sources, **5 valid articles per source**. Honor an explicit choice
  ("3 sources, 5 per source"). Scrape detail pages lazily in candidate order and
  stop a source once `limitPerSource` valid articles are inserted — rejects do
  not starve the limit, and we never pay for detail pages we do not need. A
  `sources` entry matching nothing is a `400`, not a silent full scrape.
- **Admin secret (§15):** `POST /api/scrape` requires header
  `x-SKEW-admin-secret` === `process.env.SKEW_ADMIN_SECRET`; missing/invalid →
  `401` **before** any Oxylabs call or DB read. Secret never in URL/query, never
  in browser code. Constant-time compare (length check first, then
  `crypto.timingSafeEqual`).
- **HTTP methods (§14):** scrape is `POST`. `GET /api/scrape` returns `405` with
  a short "use POST" message so a browser hit explains itself. `GET /api/sources`
  is read-only (returns sources for §8 inspection) and does **not** require the
  admin secret — §15 scopes the secret to routes that start or mutate work. State
  that in a comment so the asymmetry reads as deliberate.
- **Run logging (§9):** structured `console.info` / `warn` / `error` lines
  through the run (scrape started, selected sources, per-source start, homepage
  fetched, candidate links found, candidates rejected pre-detail, duplicates
  skipped, detail pages scraped, articles inserted, articles rejected
  post-validation, source-level errors, scrape completed/failed) + a final
  summary object:
  `{ status, sourcesChecked, candidatesFound, candidatesRejected,
  duplicatesSkipped, detailPagesScraped, articlesInserted, articlesRejected,
  articlesFailed, durationMs, rejectionReasons }` (reasons grouped by count).
  The summary is also written to `logs` via
  `createLog({ level, stage: "scrape", event: "scrape.summary", message, context })`
  and returned as the API response body.
- **Resilience:** a single source failing (Oxylabs error, bad HTML) is logged and
  skipped; the run continues with the remaining sources. Per-article failures are
  counted, never fatal. "Better to insert fewer good articles than bad ones"
  (§16).
- **Concurrency:** sources run **sequentially** (clear logs, gentle on the
  Oxylabs account); detail pages within one source run through a small fixed pool
  of **3**. No unbounded `Promise.all` over candidates.
- **Server-only boundary (§21):** every new `lib/scraping/*` and `lib/pipeline/*`
  module starts with `import "server-only"` (cheerio must never reach a client
  bundle). Oxylabs credentials and the admin secret are read from `process.env`
  in server code exclusively.
- **No status/polling route (§16/§17):** the manual scrape is synchronous — the
  summary returns in the `POST /api/scrape` response. No run-id polling.

## Files likely to change

**Add**

- `lib/scraping/oxylabs.ts` — server-only Oxylabs Realtime client:
  `fetchHtml(url, options?)` → `{ html, statusCode, finalUrl, rendered }`, Basic
  Auth, timeout, typed `OxylabsError`.
- `lib/scraping/extract.ts` — `extractCandidateLinks(html, source)` → visible
  story-card links only (Cheerio), absolutized against the source host.
- `lib/scraping/candidate-url.ts` — `NON_ARTICLE_PATTERNS`, `isRejectedUrl(url)`,
  `isLikelyArticleUrl(url, source)`, `normalizeUrl(url, base)`, and the per-host
  heuristic table; the single home of the non-article reject list.
- `lib/scraping/article.ts` — `parseArticle(html, url, source)` →
  `{ title, imageUrl, publishedAt, canonicalUrl, rawText }` or a typed rejection;
  includes the content gate + `raw_text` cleanup helpers.
- `lib/pipeline/scrape.ts` — `runManualScrape({ sources, limitPerSource })`
  orchestrator: loads sources, runs the shared per-source pipeline, aggregates
  counts/reasons, does run logging, returns the summary. Also exports the
  reusable per-source pipeline (HTML passed in) for §18.
- `lib/pipeline/types.ts` — `ScrapeSummary`, `RejectionReason` (a **string
  union**, so `rejectionReasons` is exhaustive and type-checked), per-source
  result types (typed pipeline results, §21).
- `app/api/scrape/route.ts` — thin `POST` handler: admin-secret guard → parse
  body → `runManualScrape(...)` → `Response.json(summary)`; plus a `GET`
  returning `405`.
- `app/api/sources/route.ts` — thin `GET` handler returning sources
  (id, name, listing_url, active) for §8 inspection.

**Add to existing**

- `lib/supabase/queries/articles.ts` —
  `articleUrlsExist(urls: string[]): Promise<Set<string>>` (≤15 per `.in()`,
  checks `url` + `canonical_url`) and `insertArticle(row: ArticleInsert)`
  (append-only, duplicate-safe). Existing read functions untouched.

**Change**

- `package.json` / `package-lock.json` — add `cheerio@1.2.0` (`--save-exact`,
  lockfile committed).
- `.env.example` — drop "not yet wired up" from the Oxylabs block (the three vars
  are already listed).
- `.env.local` — rename `X-SKEW-admin-secret` → `SKEW_ADMIN_SECRET`, same value.

**Do not change:** `supabase/schema.sql`, `supabase/seed.sql`,
`lib/supabase/types.ts`, `next.config.ts`, `proxy.ts`, any component, any page.

## Implementation requirements

- **Oxylabs client:** `POST https://realtime.oxylabs.io/v1/queries`, headers
  `Authorization: Basic base64(user:pass)` + `Content-Type: application/json`,
  body `{ source: "universal", url }` (+ `render: "html"` when asked).
  `AbortSignal.timeout()` — 180 s rendered, 90 s plain. Read
  `results[0].content` (HTML string), `results[0].status_code`,
  `results[0].url`. Throw a typed `OxylabsError` on network error, non-200
  Oxylabs response (401/403/429 get explicit messages), missing/empty `content`,
  or `results[0].status_code >= 400`. Credentials are read inside the function
  and never interpolated into an error.
- **Homepage extraction:** parse with Cheerio; remove
  `script, style, noscript, nav, header, footer, aside, form, [role="navigation"],
  [role="banner"], [role="contentinfo"]` before collecting; take `<a href>` from
  what remains; keep a link only if its anchor text is ≥25 characters **or** the
  anchor contains/sits inside an `h1|h2|h3|h4` (that is what "visible story-card
  link" means in practice — it drops icons, chrome, and "More" links);
  absolutize relative URLs against the source host; drop cross-host and
  non-`http(s)` links; unique-set the result before filtering. Return the raw
  candidate list — **filtering happens separately** so the run log can report
  "candidates found" and "candidates rejected" as distinct numbers (§9).
- **Adaptive render:** if a homepage yields fewer than
  `MIN_CANDIDATES_BEFORE_RENDER = 5` candidates after filtering and was not
  already rendered, re-fetch it **once** with `render: "html"` and redo
  extraction + filtering; log the retry. Likewise, an article rejected for a
  render-fixable reason (`missing-image`, `missing-date`, `thin-body`) is
  re-fetched **once** rendered and re-validated. Structural rejections
  (`url-not-article-shaped`, `generic-title`, `canonical-not-article`) are never
  retried. One retry, never a loop.
- **Candidate filtering:** apply `normalizeUrl` (lowercase host, strip fragment,
  strip the query string entirely — none of these five hosts need one to identify
  an article — collapse a trailing slash), reject cross-host, reject the
  homepage path and reject-list paths, then `isLikelyArticleUrl`. Uncertain →
  reject.
- **Detail scrape + validate:** for each surviving candidate up to the per-source
  cap, `fetchHtml` the detail page, `parseArticle`, run the content gate, clean
  `raw_text`. Only on a full pass, build an `ArticleInsert` (`source_id`, `url`,
  `canonical_url`, `title`, `image_url`, `published_at`, `raw_text`,
  `analyzed_at: null` — `scraped_at` uses the column default) and insert
  append-only. Stop the source once `limitPerSource` valid inserts succeed.
- **Dedupe:** before detail-scraping a source's candidates, call
  `articleUrlsExist` on the normalized candidate set (chunked ≤15) and drop known
  URLs; also skip on a canonical match after parse; rely on the DB `url` unique
  constraint as the final guard (catch `23505` and count it as a duplicate, not a
  failure).
- **Logging:** structured console lines through the run + one final summary
  object; also persist the summary via `createLog`. `createLog` already swallows
  its own failures, so **logging can never take a run down** — do not wrap it in
  a second try/catch that would hide real errors.
- **Route handlers:** thin; no business logic. Validate method, secret, and body
  shape (hand-written checks, no Zod); delegate to `lib/pipeline`. Return
  `Response.json(summary, { status })`. `export const runtime = "nodejs"`
  (cheerio + Buffer), `export const dynamic = "force-dynamic"`,
  `export const maxDuration = 300` with a comment that Vercel's Hobby plan caps
  this lower while local `next dev` has no cap. On an engine throw, return `500`
  with a safe message and a logged `scrape.failed` entry — never leak
  credentials.
- **Types:** explicit return types, no `any`, no non-null assertions, centralized
  limits (`DEFAULT_LIMIT_PER_SOURCE = 5`, `MAX_URLS_PER_IN_QUERY = 15`,
  `OXYLABS_TIMEOUT_MS = 180_000` / `90_000`, `MIN_CANDIDATES_BEFORE_RENDER = 5`,
  `DETAIL_CONCURRENCY = 3`). Small functions.

## Security requirements

- `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, `SKEW_ADMIN_SECRET` are **server-only**
  — read from `process.env` only in server modules; never `NEXT_PUBLIC_`, never
  in a client component, never in a response body or console line. All
  scraping/pipeline modules start with `import "server-only"`.
- `POST /api/scrape` rejects a missing/invalid `x-SKEW-admin-secret` with `401`
  before doing any work. The secret is a header, never a query param, and is
  compared in constant time.
- No Oxylabs call, scraping, or insert runs from browser code (§21). Nothing in
  `app/(site)` or `components/` imports any module added here.
- **SSRF containment:** only URLs that (a) share the stored `listing_url`'s host
  and (b) pass `isLikelyArticleUrl` are ever fetched. The request body cannot
  supply a URL — only source names/ids. Non-`http(s)` schemes are dropped at
  normalization.
- Error responses never echo credentials, the admin secret, or raw Oxylabs auth
  details.
- Scraping writes are append-only; the pipeline never deletes or updates existing
  article rows.
- `.env.local` stays gitignored; `.env.example` holds placeholders only. Cheerio
  pinned exactly, lockfile committed.

## Acceptance criteria

- `POST /api/scrape` with a valid `x-SKEW-admin-secret` runs the full
  scrape-to-insert pipeline for the selected (or all active) sources and returns
  the summary JSON; the server terminal shows the structured run log + the final
  summary object.
- Missing/invalid admin secret → `401`, no scraping performed, no Oxylabs call.
- `GET /api/scrape` → `405`.
- Only valid article detail pages are inserted; homepages, listing/category/
  topic/author/show/podcast/live/game/product/corporate pages, and every other
  non-article reject-list URL are never stored as articles.
- Duplicates (existing `url` / `canonical_url`) are skipped, not re-inserted or
  overwritten; existing rows are untouched (append-only).
- Every inserted article has a non-empty `title`, a real `image_url`, a real
  `published_at`, and clean `raw_text` reading like one article; `analyzed_at` is
  null (analysis is §19).
- No `.in()` call ever receives more than 15 URLs (§9).
- One failing source does not abort the run — the others still complete.
- A homepage yielding <5 candidates is retried **once** rendered; an article
  rejected for a missing body/image/date is retried **once** rendered. Nothing
  retries twice.
- The per-source pipeline has no direct Oxylabs import for homepage HTML — §18
  can hand it scheduler HTML without touching pipeline code.
- `GET /api/sources` returns the sources for §8 inspection and requires no
  secret.
- No Oxylabs credentials or admin secret appear in the client bundle or any
  response body.
- `npm run typecheck`, `npm run lint`, and `npm run build` all pass. No `any`, no
  unrelated refactors.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (new API routes + server modules affect the build)

Report the actual output of each. Do not claim a check passed without running it.

## Manual test steps

**Prereqs:** `.env.local` has `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, the
Supabase vars, and — after the rename above — `SKEW_ADMIN_SECRET`;
`supabase/schema.sql` + `supabase/seed.sql` already applied (5 active sources).
Run `npm run dev` and **watch the dev-server terminal** — scrape progress logs
there (§17).

1. **Inspect sources (§8):**

   ```bash
   curl -s http://localhost:3000/api/sources | jq
   ```

   Expect the 5 active sources (id, name, listing_url).

2. **Missing secret → 401:**

   ```bash
   curl -i -X POST http://localhost:3000/api/scrape \
     -H 'Content-Type: application/json' -d '{}'
   ```

   Expect `401` and **no** scraping activity in the terminal. Repeat with
   `-H 'x-SKEW-admin-secret: wrong-value'` — also `401`.

3. **Wrong method → 405:**

   ```bash
   curl -i http://localhost:3000/api/scrape
   ```

4. **Scrape a subset (3 sources, 5 per source):**

   ```bash
   curl -s -X POST http://localhost:3000/api/scrape \
     -H 'Content-Type: application/json' \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
     -d '{"sources":["Reuters","NPR","BBC"],"limitPerSource":5}' | jq
   ```

   Watch the terminal for per-source start, homepage fetched, candidates
   found/rejected, duplicates skipped, detail pages scraped, inserted/rejected
   counts, and the final summary object. The response body is that summary.

5. **Default scrape (all active, 5 each)** — takes a few minutes:

   ```bash
   curl -s -X POST http://localhost:3000/api/scrape \
     -H 'Content-Type: application/json' \
     -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" -d '{}' | jq
   ```

6. **Verify in Supabase** (SQL Editor):

   ```sql
   select s.name, a.title, a.url, a.published_at, a.image_url,
          length(a.raw_text) as text_len, a.analyzed_at
   from public.articles a
   join public.sources s on s.id = a.source_id
   where a.url <> 'https://example.invalid/skew-demo-rates-hold'
   order by a.scraped_at desc;
   ```

   Check every row by eye: the URL is a real article (not a section / topic /
   show / live page), the title is article-specific, `image_url` and
   `published_at` are populated, `text_len` ≥ 900, `analyzed_at` is null. Then
   confirm the `logs` table has the `scrape.summary` row.

7. **Read one body end to end** — the check that catches page dumps:

   ```sql
   select raw_text from public.articles order by scraped_at desc limit 1;
   ```

   It must read like a single article: no nav labels, no "Sign up for our
   newsletter", no CSS class strings, no "Most read".

8. **Idempotency / append-only:** re-run step 4 immediately → the same articles
   are reported as duplicates skipped, `articlesInserted` is 0 for already-seen
   URLs, and nothing was deleted:

   ```sql
   select count(*) from public.articles;
   ```

9. **Failure path:** comment out `OXY_WSA_PASSWORD` in `.env.local`, restart
   `npm run dev`, re-run step 4. Expect a clear error naming the missing
   variable, a `failed` status or per-source error in the summary, **no
   credential value anywhere** in the response or terminal, and no partial junk
   rows in `articles`. Restore it afterwards.

10. Articles will **not** appear on the home page yet — that needs AI analysis
    (`analyzed_at` set) in §19. Confirm via the DB, not `/`.

11. Re-run `npm run typecheck && npm run lint && npm run build` → all pass.
