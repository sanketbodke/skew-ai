# Prompt: News Details Page UI (SKEW)

## Goal

Build the SKEW news details page at `/news/[id]` to match
`public/ui-design/03-news-details-page.png`: a two-column reading layout — article
column (kicker, headline, byline + inert actions, hero image, Bias Distribution
panel, article body, Related Stories) and an analysis sidebar (Bias Analysis, AI
Summary, Sentiment & Language) — followed by a full-width newsletter band, all
inside the existing site chrome. Display-only: the page reads from the same typed
data module the home page uses, so swapping in Supabase + pgvector later is a
per-file change (AGENTS.md §5). No scraping, no analysis, no pipeline state.

The page must surface every field AGENTS.md §19 requires on the details surface:
summary, sentiment, framing percentages, confidence, framing notes, loaded terms,
and disclaimer.

## Skills read

- `AGENTS.md` — §1 (scope: news details page), §5 (architecture layers, "UI must
  display stored data only"), §7 (`articles` / `article_analyses` / `sources`
  fields), §19 (required details-page fields, AI-estimated framing), §20 (related
  articles via pgvector, limit 5), §21 (standards, no `any`), §22 (checks).
- `node_modules/next/dist/docs/` — verified against these docs, not memory
  (Next 16.2.12):
  - `01-app/01-getting-started/03-layouts-and-pages.md` — dynamic segments.
  - `01-app/03-api-reference/03-file-conventions/page.md` — **`params` is a
    `Promise`** and must be awaited: `params: Promise<{ id: string }>`.
  - `01-app/01-getting-started/14-metadata-and-og-images.md` — `generateMetadata`.
- No feature skill applies (clerk / supabase / oxylabs / ai-sdk are out of scope
  for this UI task). Tailwind v4 `@theme` tokens per the existing project pattern.

## Existing code inspected

- `prompts/home-page-ui.md` — the approved companion prompt; this page reuses its
  conventions (tokens only, inert controls, Server Components, deterministic dates).
- `app/(site)/layout.tsx` — `UtilityBar` → `SiteHeader` → **`TopicRail`** →
  `<main className="flex-1 bg-surface">` → `SiteFooter`.
- `app/(site)/page.tsx` — home grid; awaits `getHomeArticles()`, links cards to
  `/news/{id}` (route does not exist yet — this task creates it).
- `app/globals.css` — Tailwind v4 `@theme` token set, `container-page` (1280 /
  24px), `no-scrollbar`. Light theme only.
- `components/ui/bias-meter.tsx` — `size` (`sm` h-6 / `md` h-7), `compact`
  (h-5 + border + white center + `L 20%` short label), `showScale`,
  `MIN_LABEL_PERCENT` clipping, `role="img"` + aria-label.
- `components/ui/badge.tsx` — tones `neutral | left | center | right`.
- `components/ui/button.tsx` — `primary | secondary | outline | text`.
- `components/news/news-card.tsx` — vertical home card; `BIAS_TONES` map lives here.
- `components/news/article-card.tsx` — horizontal design-sheet card used by
  `/design-system`; **not** the related-stories card (that one is far smaller, has
  no excerpt and no meter). Leave it untouched.
- `components/layout/{utility-bar,site-header,topic-rail,site-footer}.tsx` — chrome.
- `lib/news/types.ts` — `HomeArticle`, `ArticleAnalysisSummary`,
  `ArticleSourceSummary`, `SentimentLabel`, `BiasLabel`.
- `lib/news/mock-articles.ts` — `MOCK_HOME_ARTICLES`, 12 fixtures; ids are slugs
  (e.g. `trump-iran-peace-proposal`), images from `picsum.photos`.
- `lib/news/get-home-articles.ts` — `getHomeArticles(limit)`, the Supabase seam.
- `lib/format.ts` — `formatPublishedDate`, `formatFullDate`, `formatConfidence`,
  `titleCase`; locale and time zone pinned to `en-US` / `UTC`.
- `next.config.ts` — `images.remotePatterns` already allows `picsum.photos`.
- `package.json` — Next 16.2.12, React 19.2.4, Tailwind v4, lucide-react. No
  Supabase / Clerk deps installed.

## Decisions / assumptions

Confirmed with the user before writing this prompt:

1. **Third sidebar card is repurposed.** The reference "Source Breakdown" card
   aggregates 12 outlets with a per-outlet bias table; SKEW stores exactly one
   source per article, so that data can never exist. The slot becomes
   **Sentiment & Language**: sentiment label + score, and the loaded-terms list.
   This keeps the three-card sidebar and covers the §19 requirement to display
   sentiment and loaded terms. No invented multi-source numbers anywhere.
2. **AI Summary renders adaptively.** `article_analyses.summary` is one text
   field. Split it on blank lines: two or more blocks render as the reference's
   bullet list, a single block renders as a paragraph. Fixtures are written
   multi-line so the page matches the comp; real single-paragraph AI output still
   renders correctly with no component change.
3. **Byline chrome is derived, never invented.** No author, read time, or photo
   caption exists in the schema. Byline shows the **source name**; read time is
   computed from `rawText` word count at 200 wpm; the image credit line renders
   as "Photo via {source name}". The reference's descriptive caption line is
   dropped rather than fabricated.

Further decisions:

4. **Topic rail moves to the home page.** The reference details page has no chip
   rail between the header and the content. Move `<TopicRail />` out of
   `app/(site)/layout.tsx` and render it at the top of `app/(site)/page.tsx`. The
   rail is full-bleed and sets its own `bg-background`, so it renders identically
   inside `<main>`. The home page must look unchanged.
5. **Fixtures become full article details.** `ArticleDetail extends HomeArticle`,
   so one fixture list can serve both surfaces. Rewrite `lib/news/mock-articles.ts`
   to export `MOCK_ARTICLES: ArticleDetail[]` — the same 12 articles, now each with
   `rawText` and the full analysis (summary, framing notes, loaded terms,
   disclaimer, model, analyzedAt). `getHomeArticles()` returns them typed as
   `HomeArticle[]`; every card on the home grid therefore resolves to a real
   details page. Update the one import in `get-home-articles.ts`; do not change
   its signature.
6. **Two new read seams.** `getArticleById(id)` → `ArticleDetail | null` (future
   `lib/supabase/queries/articles.ts`) and `getRelatedArticles(articleId)` →
   `HomeArticle[]` (future pgvector cosine query, AGENTS.md §20). Both `async`.
7. **Related stories cap is 5, not 6.** AGENTS.md §20 fixes the related-articles
   limit at 5; the comp draws a 2 × 3 grid of 6. Follow AGENTS.md — 5 cards, so
   the last grid cell is empty at two columns. Mock ordering stands in for cosine
   distance; when the current article has no related results the section is not
   rendered at all (§20: hide when there is no embedding).
8. **`BiasMeter` gains `outlined`, additively.** The Bias Distribution panel needs
   the bordered bar with a white center segment *and* full labels ("Left 20%"),
   a combination `compact` cannot express because it also abbreviates to "L 20%".
   Add `outlined?: boolean`; `compact` keeps implying it. Defaults are untouched,
   so `/design-system`, the home cards, and `ArticleCard` render byte-identically.
9. **Sidebar bars are scaled to the largest share**, as drawn in the reference —
   the dominant row's bar fills its track and the others are proportional to it.
   The numeric percentages next to them are the true stored values. All three
   percentages render in foreground colour; the bars carry the bias colour. (The
   comp tints only the "Left" figure red, which reads as an artefact.)
10. **Everything outside §1 scope stays inert**, per the home-page precedent:
    Save, Share, More, "How We Analyze Bias", "Provide Feedback", the newsletter
    email field and its Subscribe button. They are `<button type="button">` /
    uncontrolled `<input>` with no handler, no href, no form action — no fake
    routes, no 404s, no submit navigation.
11. **Unknown id → `notFound()`**, rendering the default 404. No custom
    `not-found.tsx` in this task.
12. **No sticky sidebar.** The reference shows a plain second column; the sidebar
    is `self-start` and scrolls with the page.

## Files likely to change / add

| File | Change |
| --- | --- |
| `app/(site)/layout.tsx` | Remove `<TopicRail />` (moves to the home page) |
| `app/(site)/page.tsx` | Render `<TopicRail />` above the "Top News" container |
| `app/(site)/news/[id]/page.tsx` | **New** — details route; `await params`, `getArticleById`, `notFound()`, `generateMetadata` |
| `components/news/article-header.tsx` | **New** — kicker, `<h1>`, byline row + inert Save / Share / More |
| `components/news/article-hero.tsx` | **New** — 16/9 image + "Photo via {source}" credit line |
| `components/news/bias-distribution.tsx` | **New** — bordered panel: heading + info, `BiasMeter`, AI-estimated + confidence line |
| `components/news/article-body.tsx` | **New** — `rawText` split into `<p>` blocks |
| `components/news/related-stories.tsx` | **New** — heading + 2-column grid |
| `components/news/related-story-card.tsx` | **New** — compact thumb + kicker + 2-line title + date · read time |
| `components/analysis/analysis-card.tsx` | **New** — shared sidebar card shell (title + info icon + children) |
| `components/analysis/bias-analysis-card.tsx` | **New** — overall framing, L/C/R rows, framing notes, inert button |
| `components/analysis/ai-summary-card.tsx` | **New** — model/date meta, adaptive summary, disclaimer, inert button |
| `components/analysis/sentiment-card.tsx` | **New** — sentiment label + score, loaded terms list |
| `components/layout/newsletter-band.tsx` | **New** — "Stay Informed. Stay Balanced." band |
| `components/ui/bias-meter.tsx` | Add `outlined?: boolean`; `compact` implies it; defaults unchanged |
| `lib/news/types.ts` | Add `ArticleAnalysisDetail`, `ArticleDetail`; keep existing types exported |
| `lib/news/mock-articles.ts` | Rewrite as `MOCK_ARTICLES: ArticleDetail[]` (same 12 articles, now with body + full analysis) |
| `lib/news/get-home-articles.ts` | Import `MOCK_ARTICLES`; signature and behaviour unchanged |
| `lib/news/get-article.ts` | **New** — `getArticleById(id)` |
| `lib/news/get-related-articles.ts` | **New** — `getRelatedArticles(articleId, limit)`, `RELATED_ARTICLE_LIMIT = 5` |
| `lib/format.ts` | Add `formatReadTime(text)` and `formatSentimentScore(score)` |

`components/news/article-card.tsx`, `/design-system`, and the site chrome
components are not to be modified.

## Visual interpretation (measured from the reference)

Reference canvas is 1024px wide. Content spans x≈43→981; the article column is
x≈43→668 (≈625px, 66.6%), the sidebar x≈705→981 (≈276px, 29.4%), gutter ≈32px.
Keep the established `container-page` rather than re-deriving a grid, and express
the split as `lg:grid-cols-[minmax(0,1fr)_340px] gap-8`.

Page background is `bg-surface` (from `<main>`); the article column sits directly
on it with **no card**. Every panel (Bias Distribution, the three sidebar cards,
the newsletter band) is `rounded-lg border border-border bg-background`.

**Article column, top to bottom** (vertical rhythm ~24px):

- **Kicker** — `text-caption text-muted-foreground`, the source name.
- **Headline** — `<h1>` `text-h1` (32px/700), `text-balance`, wraps to ~2 lines,
  ~12px below the kicker.
- **Byline row** — `text-body-sm`, `flex flex-wrap items-center justify-between`
  with a top `border-divider`-free 16px gap. Left: `By {source}` (foreground,
  medium) · `{published date}` · `{n} min read` (muted), separated by thin
  vertical `text-divider` bars as in the comp. Right: `Save` + lucide `Bookmark`,
  `Share` + `Share2`, then `MoreHorizontal` — all muted, hover foreground, inert.
- **Hero image** — `aspect-[16/9]`, `rounded-md`, `object-cover`, `priority`.
  Below it, `text-caption text-muted-foreground`: "Photo via {source name}".
  Null `imageUrl` → the neutral `Newspaper` placeholder block used by the cards.
- **Bias Distribution panel** — `p-4`. Header row: "Bias Distribution"
  (`text-body-sm font-semibold`) + 14px lucide `Info` with
  `title="Framing is AI-estimated"`. Then `BiasMeter` at `size="md"` `outlined`:
  ~28px bar, `rounded-sm`, `border-border`, segments `Left 20%` (`bg-bias-left`,
  white), `Center 31%` (white fill, foreground text), `Right 49%`
  (`bg-bias-right`, white). Then `text-caption text-muted-foreground`:
  "AI-estimated framing · {n}% confidence".
- **Article body** — paragraphs at `text-body-lg` with `leading-[1.75]`, ~16px
  apart, full column width. Straight from `rawText`; no excerpt, no truncation.
- **Related Stories** — top `border-divider` + 24px padding, heading
  `text-h4 font-semibold`, then `grid gap-x-6 gap-y-5 sm:grid-cols-2`.
  Card: `flex gap-3`; thumbnail `size-14 shrink-0 rounded-sm object-cover`
  (72×56 in the comp); text block = kicker (`text-caption` muted, source name),
  title (`text-body-sm font-semibold leading-snug line-clamp-2`, links to
  `/news/{id}`, hover `text-accent`), meta (`text-caption` muted,
  `{date} · {n} min read`).

**Sidebar cards** — `p-5`, `gap-6` between cards. Every card header is a row:
title `text-h4 font-semibold` + muted 16px lucide `Info` on the right with a
descriptive `title`.

- **Bias Analysis** — "Overall Bias" (`text-caption` muted); the headline value
  `{Framing label} {n}%` at `text-h2` coloured `text-bias-left` /
  `text-bias-right` / `text-foreground` (center, mixed, unclear) where `{n}` is
  that label's percentage — for `mixed`/`unclear` use the largest share and label
  it accordingly; sub-line `text-caption text-muted-foreground`
  "AI-estimated · {n}% confidence". `border-t border-divider`, then three rows
  (`Left` / `Center` / `Right`): label `text-body-sm` (w-16), percentage
  `text-body-sm` (w-10, right-aligned), then a `h-1.5 flex-1 rounded-full
  bg-surface-strong` track holding a `bg-bias-*` fill scaled to the largest share
  (decision 9). Divider, then the **framing notes** at
  `text-body-sm text-muted-foreground`. Then a full-width `Button variant="secondary"`
  "How We Analyze Bias" (inert).
- **AI Summary** — meta line `text-caption text-muted-foreground`:
  "Generated {analyzed date} · {model}". Then the adaptive summary (decision 2):
  `<ul class="list-disc pl-4">` with `text-body-sm` items ~12px apart, or a single
  `<p>`. Then the **disclaimer** at `text-caption text-muted-foreground`, then a
  full-width `Button variant="secondary"` "Provide Feedback" (inert).
- **Sentiment & Language** — a row "Overall sentiment" (`text-body-sm` muted) +
  sentiment `Badge`; a row "Sentiment score" + `formatSentimentScore` value.
  `border-t border-divider`, then "Loaded Terms" (`text-body-sm font-semibold`)
  with the count, then the terms as a `<ul>` of `text-body-sm` rows ~10px apart,
  each prefixed by a small `bg-bias-left/60` dot. When `loadedTerms` is empty,
  render "No loaded language detected." in muted caption instead of an empty list.

**Newsletter band** — full content width below both columns, ~40px above it.
`px-6 py-5`, `flex flex-col gap-4 md:flex-row md:items-center md:justify-between`.
Left: "Stay Informed. Stay Balanced." (`text-h4 font-semibold`) + "Get the top
stories and bias analysis delivered to your inbox." (`text-body-sm` muted).
Right: `<input type="email">` (`h-10 w-full md:w-72 rounded-md border border-border
px-3 text-body-md placeholder:text-muted-foreground`, `sr-only` label,
placeholder "Enter your email") + `Button` "Subscribe". Inert — no `<form>`, no
action, so nothing can submit or navigate.

**Branding.** The reference is the "biasly" comp. Every wordmark and credit
renders **SKEW** via the existing chrome. The reference brand name must not appear
in code, copy, or fixtures.

## Typography, spacing, colour rules

- Only `@theme` tokens — no raw hex in components. This task adds **no** new token.
- Type steps come from the scale utilities (`text-h1`, `text-h2`, `text-h4`,
  `text-body-lg`, `text-body-sm`, `text-caption`). The two deliberate compositions
  are the article body (`text-body-lg leading-[1.75]`, longer measure than the
  token's 1.6) and related-story titles (`text-body-sm font-semibold leading-snug`).
- Spacing on the 4px scale (`gap-2`, `gap-3`, `gap-6`, `gap-8`, `py-8`, `p-5`).
- Bias colours only ever come from `bias-left` / `bias-center` / `bias-right`;
  sentiment uses `Badge` tones, never a new colour.

## Responsiveness

- Layout: single column below `lg`; at `lg` the article column and the 340px
  sidebar sit side by side. Stacked order is article → sidebar → newsletter.
- Headline drops from `text-h1` to `text-h2` below `sm`.
- Byline row wraps; the action group moves to its own line below `sm` rather than
  overflowing.
- Related stories: 1 column below `sm`, 2 columns at `sm` and up.
- Newsletter band stacks below `md`; the input goes full width.
- Bias meter labels rely on the existing `MIN_LABEL_PERCENT` clipping, so narrow
  segments drop their label instead of overflowing at small widths.
- No horizontal page overflow between 320px and 1440px; long headlines and terms
  wrap instead of clipping the layout.

## Implementation requirements

- TypeScript, explicit prop types, no `any`.
- Every file in this task is a **Server Component**. Nothing needs `"use client"` —
  inert controls have no handlers and the email input is uncontrolled. Do not add
  `"use client"` anywhere.
- `app/(site)/news/[id]/page.tsx`: `params` is a `Promise` (Next 16) —
  `const { id } = await params`. Call `getArticleById(id)`, `notFound()` when
  null, and `getRelatedArticles(id)` for the section. Export `generateMetadata`
  building the title from the article title and the description from the first
  block of the summary; it must also await `params` and tolerate a missing article.
- Components are presentational and take data as props; only the page calls the
  `lib/news` read functions. UI does not scrape, analyse, or mutate anything (§5).
- Percentages render exactly as stored — no recomputation, no normalising, no
  rounding of the stored integers. `formatConfidence` handles the 0–1 → % step.
- Dates go through `lib/format.ts` only, so server and client markup match
  (pinned `en-US` / `UTC`; no relative "2h ago").
- `formatReadTime(text)` = `Math.max(1, Math.round(words / 200))` + " min read",
  where words are whitespace-separated tokens; it must return "1 min read" for
  empty text rather than "0 min read" or `NaN`.
- Paragraph splitting: split `rawText` on blank lines, trim, drop empties. If the
  result is a single block, render that one paragraph — never crash on empty text.
- `next/image` for the hero (`priority`, `sizes` for the ~625px column) and the
  related thumbnails (`sizes="56px"`).
- Every icon is lucide-react, matching the reference's line style.
- Accessibility: exactly one `<h1>` (the article headline); sidebar card titles
  are `<h2>`, "Related Stories" is `<h2>`, related-story titles `<h3>`. The
  `BiasMeter` keeps its `role="img"` + aria-label; the sidebar bars are decorative
  (`aria-hidden`) because the adjacent numbers already state the values. Icon-only
  controls (More, info icons) get `sr-only` text. Hero image alt is `""`
  (decorative — the headline carries the meaning), consistent with the cards.
- No unrelated refactors. `/design-system` and `/` must render exactly as they do
  today (the topic rail moves file, not appearance).

## Security requirements

- Pure UI: no secrets, no network calls from components, no server-only
  credentials touched. Nothing new is exposed to browser code.
- Fixtures are a plain module with no keys and no runtime configuration.
- Save / Share / Subscribe / feedback controls are inert — no Clerk wiring, no
  publishable key referenced, no outbound request of any kind.
- `rawText` is rendered as React text nodes only; no `dangerouslySetInnerHTML`
  anywhere, so future scraped article text cannot inject markup.

## Acceptance criteria

1. `/news/trump-iran-peace-proposal` renders, in reference order: kicker,
   headline, byline + actions, hero image + credit, Bias Distribution panel,
   article body, Related Stories, then the newsletter band — with the analysis
   sidebar beside the article column at `lg` and above.
2. The sidebar shows three cards: Bias Analysis, AI Summary, Sentiment & Language.
3. The page displays every §19 details-page field: neutral summary, sentiment
   label, framing percentages (L/C/R), confidence, framing notes, loaded terms,
   and the disclaimer. Framing is labelled AI-estimated wherever it appears.
4. Bias Distribution segments are proportional, total 100, and carry full labels
   ("Left 20%", "Center 31%", "Right 49%") with a white bordered centre segment.
5. Every card on `/` links to a details page that resolves — all 12 fixtures have
   a body and a full analysis. An unknown id renders the 404.
6. Related Stories shows up to 5 cards, each linking to its own details page; the
   section is absent when there are no related articles.
7. Read time, byline, and photo credit are derived from stored fields only — no
   author, caption, or multi-source figure appears anywhere.
8. Inert controls are visually complete, do nothing, and never navigate; the
   newsletter input cannot submit.
9. The topic rail appears on `/` exactly as before and does **not** appear on the
   details page. `/design-system` is visually unchanged.
10. No horizontal overflow between 320px and 1440px; the layout collapses to one
    column below `lg`.
11. No `"use client"` was added; no hydration warnings and no `next/image`
    configuration errors in the console.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (new route and new server modules)

Report exact output; do not claim a check passed without running it.

## Manual test steps

1. `npm run dev -- -p 3001` and open `http://localhost:3001/`. (This project runs
   on port 3001; use it for every URL below.)
2. Confirm the home page is unchanged — utility bar, header, topic chip rail,
   "Top News" grid, footer.
3. Click the first card's title. It navigates to
   `http://localhost:3001/news/trump-iran-peace-proposal`.
4. Compare against `public/ui-design/03-news-details-page.png` block by block:
   header with no chip rail, kicker + 32px headline, byline row with Save / Share /
   More on the right, 16/9 hero with the credit line, Bias Distribution panel,
   body paragraphs, Related Stories grid, newsletter band, footer.
5. In the sidebar, verify: Bias Analysis shows the framing label with its
   percentage, three labelled rows with proportional bars, the framing notes
   paragraph and the "How We Analyze Bias" button; AI Summary shows
   "Generated … · {model}", the bulleted summary, and the disclaimer; Sentiment &
   Language shows the sentiment badge, the score, and the loaded-terms list.
6. Confirm the Bias Distribution percentages match the sidebar percentages and the
   home card for the same article, and that they total 100.
7. Click Save, Share, More, "How We Analyze Bias", "Provide Feedback", then type
   an email and press Enter and click Subscribe — nothing happens, the URL does
   not change, and the page does not reload.
8. Click through two or three Related Stories cards — each opens its own details
   page with its own body, analysis, and related list.
9. Visit `http://localhost:3001/news/does-not-exist` — the 404 page renders.
10. Resize to 1440 / 1024 / 768 / 375 / 320px — the sidebar drops below the
    article at `lg`, related stories go 2 → 1 column, the newsletter band stacks,
    and nothing overflows horizontally.
11. Open `http://localhost:3001/design-system` — unchanged, still chrome-free.
12. Check the browser console: no hydration, image, or key warnings.
