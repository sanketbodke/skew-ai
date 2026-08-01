# Prompt: Home Page UI (SKEW)

## Goal

Build the SKEW home page to match `public/ui-design/02-homepage.png`: a dark utility
bar, the site header (menu + wordmark + nav + auth actions), a horizontally
scrollable topic chip rail, a "Top News" 3-column card grid, and the dark site
footer. Display-only — the page reads from a typed data module that mirrors the
future Supabase `articles + article_analyses + sources` join, so swapping in real
queries later is a single-file change. No scraping, no analysis, no pipeline state
(AGENTS.md §5).

## Skills read

- `AGENTS.md` — §1 (scope), §5 (architecture layers), §19 (required card fields),
  §21 (standards/boundaries), §22 (checks).
- `node_modules/next/dist/docs/` — App Router: route groups, nested layouts,
  Server Components, `next/image` remote patterns. Verify against these docs, not
  memory; this is Next 16.2.12.
- No feature skill applies (clerk / supabase / oxylabs / ai-sdk are out of scope
  here). Tailwind v4 `@theme` tokens per existing project pattern.

## Existing code inspected

- `app/globals.css` — Tailwind v4 `@theme` with the full token set (colors, radius,
  shadow, type scale) and the `container-page` utility (1280px max-width, 24px
  inline padding). Light theme only.
- `app/layout.tsx` — Poppins via `next/font/google`; `<body className="min-h-full flex flex-col">`.
- `app/page.tsx` — placeholder: centered `Logo` + link to `/design-system`.
- `app/design-system/page.tsx` (536 lines) — showcase mirroring
  `public/ui-design/01-ui-design-system.png`. Must keep rendering identically.
- `components/ui/button.tsx` — variants `primary | secondary | outline | text`.
- `components/ui/chip.tsx` — outline pill, `selected` + `withAdd` props.
- `components/ui/badge.tsx` — tones `neutral | left | center | right`.
- `components/ui/bias-meter.tsx` — sizes `sm | md`, full labels ("Left 25%"),
  center segment `bg-bias-center` (#E5E7EB), optional 0/50/100 scale.
- `components/news/article-card.tsx` — the **horizontal** card from design sheet 01
  (image left, excerpt, time-ago / read-time). Used by `/design-system`.
- `components/brand/logo.tsx` — centered column lockup, `text-h1` wordmark,
  `withTagline` + `inverted`.
- `next.config.ts` — empty config (no `images.remotePatterns` yet).
- `package.json` — Next 16.2.12, React 19.2.4, Tailwind v4, lucide-react, clsx,
  tailwind-merge. No Supabase / Clerk deps installed.

## Decisions / assumptions

Confirmed with the user before writing this prompt:

1. **Typed mock data.** No Supabase wiring in this task. Add `lib/news/types.ts` +
   `lib/news/mock-articles.ts` + `getHomeArticles()`, shaped exactly like the future
   `articles ⨝ article_analyses ⨝ sources` result, so it is later replaced by
   `lib/supabase/queries/articles.ts` with no component changes.
2. **Full layout, dead controls.** Every band in the reference is built, but controls
   outside AGENTS.md §1 scope (browser-extension link, theme Light/Dark/Auto, Set
   Location, edition switcher, hamburger, search-less nav items For You / Local /
   Blindspot, topic chips, Subscribe, Login) are inert presentation. Only the Home
   link and the article cards navigate. Inert controls render as
   `<button type="button">` with no handler — no fake routes, no 404 links.
3. **Card meta mapped to SKEW fields.** Reference "Politics · United States" →
   **source name · published date**; reference "12 sources" → **sentiment label +
   framing label + confidence**, satisfying AGENTS.md §19 (title, source, image,
   published date, sentiment label, framing label, L/C/R %, confidence all present).

Further decisions:

4. **New vertical card component, existing card untouched.** The reference home card
   is image-on-top/vertical; `components/news/article-card.tsx` is the horizontal
   card from design sheet 01 and is used by `/design-system`. Add
   `components/news/news-card.tsx` instead of mutating `ArticleCard`.
5. **Route group for site chrome.** Header/footer are shared with the future news
   details page, but `/design-system` must stay chrome-free. Create `app/(site)/layout.tsx`
   holding utility bar + header + chip rail + footer, and move the home page to
   `app/(site)/page.tsx`. URLs are unchanged (`/` stays `/`).
6. **Additive primitive changes only.** `BiasMeter` gains a `compact` presentation and
   `Chip` gains a `variant`; existing defaults and therefore `/design-system` output
   stay byte-identical.
7. **Footer band color.** The reference footer (#2B2B2B-ish) is visibly lighter than
   the near-black utility bar. Add one token `--color-surface-dark: #1f1f22` for the
   footer; the utility bar uses the existing `--color-foreground` (#0D0D0F).
8. **Deterministic dates.** Published dates are formatted server-side with an explicit
   `en-US` locale and `UTC` time zone so server and client markup match (no hydration
   mismatch, no relative "2h ago" drift).
9. **Mock images are remote.** Add `images.remotePatterns` for the mock image host.
   If the network is unavailable the card falls back to a neutral placeholder block.

## Files likely to change / add

| File | Change |
| --- | --- |
| `app/globals.css` | Add `--color-surface-dark` token + a `no-scrollbar` utility for the chip rail |
| `app/page.tsx` | **Delete** — replaced by `app/(site)/page.tsx` |
| `app/(site)/layout.tsx` | **New** — utility bar + header + chip rail + `{children}` + footer |
| `app/(site)/page.tsx` | **New** — "Top News" heading + card grid; Server Component, awaits `getHomeArticles()` |
| `components/layout/utility-bar.tsx` | **New** — dark top band |
| `components/layout/site-header.tsx` | **New** — menu, logo, nav, Subscribe/Login |
| `components/layout/topic-rail.tsx` | **New** — scrollable chip rail |
| `components/layout/site-footer.tsx` | **New** — dark footer, 4 columns + legal bar |
| `components/news/news-card.tsx` | **New** — vertical home card |
| `components/brand/logo.tsx` | Add `size` (`sm`/`lg`) + `align` (`start`/`center`) props; defaults preserve current rendering |
| `components/ui/bias-meter.tsx` | Add `compact` prop (short left label, `h-5`, bordered bar, white center); defaults unchanged |
| `components/ui/chip.tsx` | Add `variant` (`outline` default \| `filled`); default unchanged |
| `lib/news/types.ts` | **New** — `HomeArticle`, `SentimentLabel`, `BiasLabel` |
| `lib/news/mock-articles.ts` | **New** — 12 fixture articles matching the reference copy |
| `lib/news/get-home-articles.ts` | **New** — `getHomeArticles(limit?)`, async, the future Supabase seam |
| `lib/format.ts` | **New** — `formatPublishedDate()`, `formatConfidence()` |
| `next.config.ts` | Add `images.remotePatterns` for the mock image host |

## Visual interpretation (measured from the reference)

Reference canvas is 1024px wide; content spans x≈44→975. Keep the established
`container-page` (1280 max-width, 24px inline padding) rather than re-deriving a grid.
Page background is `bg-surface`; cards are `bg-background`.

**Band 1 — utility bar.** `bg-foreground`, full-bleed, ~34px tall, `text-caption`.
Left: "Browser Extension" · thin vertical divider · "Theme:" then `Light` (white,
semibold — the active state) `Dark` `Auto` (muted). Right: full date
("Monday, June 1, 2026" style) · divider · "Set Location" · globe icon +
"International Edition" + chevron. Muted text is white at ~65% opacity.

**Band 2 — header.** `bg-background`, ~64px tall, bottom `border-divider`. Left group
(gap ~24px): hamburger (lucide `Menu`, 20px), wordmark lockup, then nav links at
`text-body-md`. `Home` is active — foreground color plus a 2px foreground underline
flush with the header's bottom border; the rest are muted with a hover to foreground.
`For You` carries a small orange-red dot superscript at its top-right. Right group
(gap 12px): `Subscribe` (`Button` primary, ~radius-md) and `Login` (`Button`
secondary/outline).

**Band 3 — topic rail.** `bg-background`, bottom `border-divider`, ~48px tall.
A single non-wrapping row of filled pill chips (`bg-surface-strong`, no visible
border, `text-body-sm` medium, trailing `+`), gap ~8px, horizontally scrollable with
the scrollbar hidden. The first chip is clipped at the left edge and a chevron-right
affordance sits at the right edge — reproduce both.

**Band 4 — content.** `container-page`, ~32px top padding. "Top News" as `text-h2`,
~24px below it the grid: 3 columns, 24px gap, 24px row gap.

**Card.** `bg-background`, `border-border`, `rounded-lg`, `shadow-sm`.
- Image: full-bleed top, `aspect-[16/9]`, `object-cover`, top corners rounded to
  match the card. Info affordance top-right (~10px inset): `rounded-full`
  `bg-background/90` chip holding a 14px lucide `Info`, `title="Framing is AI-estimated"`.
- Content padding 16px, vertical rhythm 12px between blocks.
- Meta line, `text-caption`: source name (`font-semibold`, foreground) then
  ` · ` + published date (muted).
- Title: 16px / **bold** / line-height 1.3, 2–3 lines, `text-balance`, links to the
  article. Hover → `text-accent`.
- Bias meter: compact — 20px tall, `rounded-sm`, `border-border`, segments
  `L {n}%` (`bg-bias-left`, white text) / `Center {n}%` (white fill, foreground text)
  / `Right {n}%` (`bg-bias-right`, white text), labels `text-caption font-semibold`,
  dropped when a segment is too narrow to show one.
- Footer line, `text-caption`: sentiment `Badge` (neutral tone) + framing `Badge`
  (tone matching left/center/right, neutral for mixed/unclear) + muted
  "{n}% confidence". Wraps rather than overflows.

**Band 5 — footer.** `bg-surface-dark`, full-bleed, ~48px vertical padding.
`container-page` inside, 4 columns: inverted logo lockup + "Balanced news coverage /
powered by AI." tagline (2 lines, ~70% white); then `Company` (About, Careers, Press,
Contact), `Help` (Help Center, Guides, Privacy Policy, Terms of Service), `Connect`
(X, LinkedIn, Instagram, YouTube icons in a row). Column headings `text-body-sm`
semibold white; links `text-body-sm` at ~70% white, hover to full white. A
white/10 divider, then "© 2026 SKEW News. All rights reserved." at `text-caption`.

**Branding.** The reference is the "biasly" comp; every wordmark, footer credit, and
page title renders **SKEW** via the existing `Logo` component. Do not introduce the
reference brand name anywhere in code or copy.

## Typography, spacing, color rules

- Only tokens from `@theme` — no raw hex in components. New color needs go through a
  token (`--color-surface-dark` is the only addition).
- Type steps come from the scale utilities (`text-h2`, `text-body-md`, `text-body-sm`,
  `text-caption`). Card titles are the one deliberate composition: `text-h4 font-bold`
  with `leading-[1.3]`, because the reference title is 16px Bold, not the H4 Medium.
- Spacing uses the 4px scale (`gap-2`, `gap-3`, `gap-6`, `py-8`, `p-4`).
- Bias colors only ever come from `bias-left` / `bias-center` / `bias-right`.

## Responsiveness

- Grid: 1 column `<640px`, 2 columns `≥640px`, 3 columns `≥1024px`.
- Utility bar: the left group (extension + theme) hides below `md`; the right group
  keeps the edition control and drops the date below `sm`.
- Header: nav links hide below `md` (the hamburger stands in, still inert);
  `Subscribe` hides below `sm`, `Login` always visible. Wordmark scales down.
- Topic rail: horizontal scroll at every width; touch-scrollable, no wrap, no visible
  scrollbar; the right chevron hides below `sm`.
- Footer: 1 column below `sm`, 2 columns `≥640px`, 4 columns `≥1024px`.
- No horizontal page overflow at 320px; card titles wrap, no clipped text.

## Implementation requirements

- TypeScript, explicit prop types, no `any`.
- `app/(site)/page.tsx` and every layout/news component are **Server Components**.
  Nothing in this task needs `"use client"` — inert controls have no handlers, and the
  chip rail scrolls with CSS overflow, not JS. Do not add `"use client"` anywhere.
- Components are presentational and take data as props; only the page calls
  `getHomeArticles()`. UI does not scrape, analyze, or mutate anything (AGENTS.md §5).
- `getHomeArticles()` is `async` and returns `HomeArticle[]` already sorted by
  `publishedAt` descending, so the Supabase swap keeps the same signature.
- `next/image` for card images with a correct `sizes` attribute for the 1/2/3-column
  grid; render the neutral placeholder block when `imageUrl` is null.
- Percentages are rendered as stored (already integers summing to 100); the card must
  not recompute or normalize framing values.
- Every icon is lucide-react, matching the reference's line style.
- Accessibility: one `<h1>` per page (the SKEW wordmark in the header is not the h1 —
  "Top News" carries the page heading), cards are `<article>` with the title link as
  the accessible name, images have alt text, the meter keeps its `role="img"` +
  aria-label, icon-only controls get `sr-only` labels, `aria-current="page"` on Home.
- No unrelated refactors; `/design-system` must render exactly as it does today.

## Security requirements

- Pure UI: no secrets, no network calls from components, no server-only credentials
  touched. Nothing new is exposed to browser code.
- Mock data lives in a plain module with no keys and no runtime configuration.
- `Subscribe` / `Login` are inert — no Clerk wiring in this task, so no publishable
  key is referenced.

## Acceptance criteria

1. `/` renders all five bands in reference order: utility bar, header, topic rail,
   Top News grid, footer.
2. The grid shows 12 mock articles, 3 per row at desktop, matching the reference
   card anatomy (image → source · date → bold title → compact bias meter → meta line).
3. Each card shows title, source, image, published date, sentiment label, framing
   label, L/C/R percentages, and confidence (AGENTS.md §19).
4. Bias meter segments are proportional and total 100; the left segment is labelled
   `L {n}%`, the center is white with dark text, the bar is bordered.
5. The wordmark reads SKEW everywhere; the reference brand name appears nowhere.
6. Cards link to `/news/{id}`; the route does not exist yet, which is expected — the
   details page is a separate task.
7. Inert controls are visually complete but do nothing, and none of them navigate.
8. `/design-system` is visually unchanged.
9. No horizontal overflow between 320px and 1440px; grid reflows 1 → 2 → 3 columns.
10. No `"use client"` was added; no hydration warnings in the console.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (routes and `next.config.ts` change)

Report exact output; do not claim a check passed without running it.

## Manual test steps

1. `npm run dev -- -p 3001`, open `http://localhost:3001/`. (This project runs on
   port 3001; use it for every URL below.)
2. Compare against `public/ui-design/02-homepage.png` band by band: dark utility bar
   with theme/date/edition text, header with menu + SKEW lockup + Home underlined +
   For You dot + Subscribe/Login, chip rail scrolling horizontally, "Top News" grid,
   dark footer with four columns and the legal line.
3. On a card, confirm: source · published date, bold 2–3 line title, `L n%` /
   `Center n%` / `Right n%` bar summing to 100, and the sentiment + framing +
   confidence line. Hover a title → it turns accent blue.
4. Drag/scroll the chip rail sideways — it scrolls with no visible scrollbar and the
   page itself does not move sideways.
5. Resize to 1024 / 768 / 375 / 320px — grid goes 3 → 2 → 1 column, nav collapses,
   footer stacks, and nothing overflows horizontally.
6. Click a card title — it navigates to `/news/{id}` and 404s. Expected until the
   details-page task lands.
7. Open `http://localhost:3001/design-system` — confirm it is unchanged and has no
   site header or footer.
8. Check the browser console: no hydration or `next/image` configuration errors.
