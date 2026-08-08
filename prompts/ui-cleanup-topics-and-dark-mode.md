# Topic filtering, dark mode, working tooltips, and dead-UI removal

## Goal

Make the reference-comp chrome on the home page either real or gone.

Five threads, agreed with the user before implementation:

1. **Topic rail** — the 12 inert chips become a real topic filter backed by an
   AI-assigned, closed topic vocabulary stored on `article_analyses`.
2. **Dark mode** — the `Theme: Light / Dark / Auto` buttons in the utility bar
   are hardcoded to `Light` and wired to nothing; `globals.css` has no dark token
   set at all. Build the theme properly.
3. **Card info badge** — the `Info` icon overlaid on every card is a `<span>`
   with a `title` attribute. It shows nothing on touch and nothing on keyboard
   focus. Replace with a real tooltip.
4. **Removals** — Set Location, the International Edition dropdown chevron, and
   the whole "Stay Informed. Stay Balanced." newsletter container.
5. **Dead chrome** — placeholder buttons that will never have a page (hamburger,
   For You / Local / Blindspot, Browser Extension, footer link columns, socials)
   come out, so nothing on screen is a fake button.

## Skills read

- `AGENTS.md` (§1 scope, §5 layers, §7 schema, §19 analysis, §20 pgvector, §21
  security + the joined-filter gotcha, §22 checks)
- `.agents/skills/supabase/SKILL.md` — query patterns, RPC usage
- `.agents/skills/ai-sdk` — `generateText` + `Output.object` structured output
- `node_modules/next/dist/docs/` — `searchParams` in Next 16 (a promise), client
  vs server component boundaries

## Existing code inspected

| File | Why |
|---|---|
| `components/layout/topic-rail.tsx` | 12 hardcoded topic strings, inert chips |
| `components/ui/chip.tsx` | `withAdd` renders the trailing `+` |
| `components/layout/utility-bar.tsx` | `ACTIVE_THEME = "Light"`, Set Location, Edition chevron |
| `components/layout/site-header.tsx` | hamburger + `NAV_ITEMS` placeholders |
| `components/layout/site-footer.tsx` | `LINK_COLUMNS` + `SOCIALS` placeholders |
| `components/layout/newsletter-band.tsx` | the container to delete |
| `app/globals.css` | `@theme` token set, light only |
| `app/layout.tsx` | no theme class at all |
| `lib/clerk-appearance.ts` | light hex values hardcoded |
| `lib/ai/schema.ts` | `AnalysisOutputSchema` + `normaliseAnalysis` |
| `lib/ai/analyze-article.ts` | prompt, Groq provider, retry policy |
| `lib/ai/embed-article.ts` | the template for a second small model module |
| `lib/pipeline/analyze.ts` | two-phase run; embedding backfill is the pattern to mirror |
| `lib/supabase/queries/articles.ts` | `HOME_SELECT`, `match_related_articles` RPC precedent |
| `lib/supabase/mappers.ts` | `RelatedArticleRow` — the flat-RPC-row precedent |
| `supabase/schema.sql`, `lib/supabase/types.ts` | must move together (§7) |
| `components/news/news-card.tsx`, `article-card.tsx` | the inert `Info` span |

## Decisions and assumptions

**Closed topic vocabulary, not free-form.** A free-form `topics` field produces a
long tail of near-duplicates (`AI` / `Artificial Intelligence` / `artificial
intelligence`) and a rail whose chips match nothing. The model picks 1–3 slugs
from a fixed list of 12. This replaces the reference comp's entity-level chips
(World Cup, IPL, Arsenal FC) — those are too granular for a closed set and would
sit empty most days.

**The rail renders the full vocabulary, always.** No topic-count query. A topic
with no articles gets an honest empty state rather than disappearing, and the rail
does not reshuffle between page loads.

**Topics need a backfill phase, not a re-analysis.** Existing analyses will have
`topics = '{}'`. §19's LEFT JOIN pending check matches articles with *no*
`article_analyses` row, so it will never pick them up — exactly the trap §20's
embedding backfill already documents. A dedicated `lib/ai/classify-topics.ts`
call (~50 output tokens) is used for backfill instead of re-running the full
1200-token analysis. The user approved backfill running automatically on the next
`POST /api/analyze`.

**Filtering goes through an RPC.** §21 forbids `.eq('article_analyses.topics', …)`
— supabase-js generates broken SQL for foreign-column filters. Querying from
`article_analyses` instead would put `topics` on the owning table but move the
`published_at` ordering and the `analyzed_at` filter onto the embed, which has the
same problem. So `getHomeArticles` moves to a `list_home_articles(p_topic,
p_limit)` RPC, following the `match_related_articles` precedent. One code path
serves both the filtered and unfiltered feed.

**Dark mode is a token swap, not `dark:` utilities.** Every component already uses
semantic tokens (`bg-background`, `text-foreground`), so redefining the CSS
variables themes the whole site without touching component markup.

**The preference is a cookie, and "Auto" is the absence of one.** The first
implementation used the usual blocking inline `<script>` to apply a class before
hydration; React 19 warns about a `<script>` rendered inside a component, and it
was right — the script did not need to exist. Instead:

  * No class on `<html>` follows `prefers-color-scheme` in CSS. That covers
    "Auto", including a first visit with no cookie, entirely without JavaScript.
  * An explicit Light or Dark writes a cookie, which the root layout reads, so
    the class is in the first byte of HTML.

Both paths are correct on the first paint, so there is no flash and nothing to
`suppressHydrationWarning` around. The cost is that reading `cookies()` in the
root layout makes every route dynamic — `/design-system` and `/_not-found` were
static before. Neither has anything to prerender.

**Shared theme values live in `lib/theme.ts`, not the client module.** Every
export of a `"use client"` file becomes a client *reference* when a server
component imports it, so a `THEME_COOKIE` imported from the store would reach
`app/layout.tsx` as an opaque proxy — the cookie lookup silently misses and every
reader gets the light theme. It type-checks perfectly; it only shows up in the
rendered HTML.

**Two surfaces need new tokens.** The utility bar is `bg-foreground
text-background` and the footer `bg-surface-dark text-background` — both rely on
the light palette's inversion and would render dark-on-dark once the tokens flip.
A `--color-band` / `--color-band-foreground` pair, defined per theme, fixes both.

**No new dependency for theming.** `next-themes` is not in the §6 stack list, and
once the cookie carries the preference the remaining job is one CSS block, one
cookie read, and one store.

**`+` comes off the chips.** The chip now means "filter by this", not "follow
this". A `+` would promise a subscription that does not exist.

## Files likely to change

**New**

- `lib/news/topics.ts` — the vocabulary: slugs, labels, type guard
- `lib/ai/classify-topics.ts` — the backfill-only topic classifier
- `lib/theme.ts` — cookie name, `Theme` types, `themeClassName` (no directive)
- `components/theme/use-theme.ts` — `useSyncExternalStore` theme store
- `components/theme/themed-clerk-provider.tsx` — Clerk with the matching palette
- `components/layout/theme-toggle.tsx` — client, wires the Light/Dark/Auto buttons
- `components/ui/info-tooltip.tsx` — hover + focus + tap tooltip

**Changed**

- `supabase/schema.sql` — `topics` column, CHECK, GIN index, `list_home_articles`
- `lib/supabase/types.ts` — `topics` on `article_analyses` Row/Insert/Update
- `lib/ai/schema.ts` — `topics` on the output schema and `NormalisedAnalysis`
- `lib/ai/analyze-article.ts` — topic rules in the system prompt
- `lib/pipeline/analyze.ts` — phase 3, topic backfill
- `lib/supabase/queries/articles.ts` — `getHomeArticles` via RPC, topic backfill queries
- `lib/supabase/mappers.ts` — `HomeArticleRpcRow` + mapper
- `app/globals.css` — dark token blocks (media query + class), band tokens
- `app/layout.tsx` — reads the theme cookie onto `<html>`
- `app/(site)/page.tsx` — `searchParams`, topic filter, empty state
- `app/(site)/news/[id]/page.tsx` — drop the newsletter band
- `components/layout/topic-rail.tsx` — links, selected state, no `+`
- `components/layout/utility-bar.tsx` — removals + `ThemeToggle`
- `components/layout/site-header.tsx`, `site-footer.tsx` — dead chrome out
- `components/news/news-card.tsx`, `article-card.tsx` — `InfoTooltip`
- `lib/clerk-appearance.ts` — dark variant
- `app/design-system/page.tsx` — keep compiling after the removals

**Deleted**

- `components/layout/newsletter-band.tsx`
- `components/layout/social-icons.tsx`

## Implementation requirements

### Topics

- Vocabulary (12): `politics`, `business-markets`, `technology`,
  `artificial-intelligence`, `sports`, `health`, `science`,
  `climate-environment`, `world`, `crime-justice`, `entertainment`, `education`.
- `topics text[] not null default '{}'` on `article_analyses`, with a CHECK that
  every element is in the vocabulary and a GIN index for `@>` lookups.
- `AnalysisOutputSchema.topics`: `z.array(z.enum(TOPIC_SLUGS)).min(1).max(3)`.
  `normaliseAnalysis` dedupes and caps at 3.
- The system prompt gains topic rules: pick what the article is *about*, prefer
  fewer topics, never pad to three.
- Phase 3 of `runAnalysis`: find analyses with `topics = '{}'`, classify, update.
  Failures are counted and stepped over, never fatal — same policy as embeddings.
- `list_home_articles(p_topic text default null, p_limit int default 12)` —
  `security invoker`, `set search_path = ''`, schema-qualified, returns flat
  columns; filters `analyzed_at is not null` and, when `p_topic` is non-null,
  `an.topics @> array[p_topic]`; orders `published_at desc`.
- `getHomeArticles({ topic, limit })` calls it and maps through a new
  `toHomeArticleFromRpc`.

### Dark mode

- The dark hex values are defined once as `--dark-*` on `:root`, then mapped onto
  the theme tokens twice: under `@media (prefers-color-scheme: dark)` scoped to
  `:root:not(.light)`, and under `.dark`. No `@custom-variant` — nothing in the
  codebase uses a `dark:` utility, and the variant would have to straddle a media
  boundary to be correct.
- New `--color-band` / `--color-band-soft` / `--color-band-foreground`; the
  utility bar, footer, and inverted logo use them. They are dark in both themes,
  which is why they cannot use `background` / `foreground`.
- `lib/theme.ts` holds `THEME_COOKIE`, the `Theme` types, and `themeClassName`,
  with no `"use client"` directive so the server gets real values.
- `components/theme/use-theme.ts` is a module-level store read through
  `useSyncExternalStore` — not a context provider and not a mount effect, both
  because the theme is genuinely external state and because a mount effect
  calling `setState` is a cascading render the React compiler lint rejects.
- `setTheme` writes or expires the cookie and toggles the class immediately, so a
  click takes effect without waiting for a navigation.
- `ThemeToggle` is the only client component in the utility bar; the bar itself
  stays server-rendered. Buttons carry `aria-pressed`.
- Clerk gets a dark `variables` set applied when the resolved theme is dark.

### Info tooltip

- `InfoTooltip` opens on hover, on focus, and on click/tap; closes on Escape,
  outside click, and blur. Trigger is a real `<button>` with an accessible name;
  the panel is `role="tooltip"` wired by `aria-describedby`.
- Positioned against the card, clamped inside it so it never clips at the grid
  edge.

## Security requirements

- `classify-topics.ts` is `server-only` and reads `GROQ_API_KEY`; the key is
  never interpolated into a message (§21).
- The RPC is `security invoker` with an empty `search_path`, matching
  `match_related_articles`.
- No pipeline or model call moves to browser code. `ThemeProvider`,
  `ThemeToggle`, and `InfoTooltip` are presentational client components only.
- The theme cookie holds `light` or `dark` and nothing else. `SameSite=Lax`, no
  `Secure` flag so it works over plain HTTP locally; it is a display preference
  and discloses nothing about a reader.

## Acceptance criteria

1. Clicking a topic chip filters the home grid; the active chip is visually
   selected; clicking it again clears the filter. The URL carries `?topic=`.
2. An unknown or empty `?topic=` renders the unfiltered feed rather than erroring.
3. A topic with no articles renders an honest empty state.
4. New analyses store 1–3 topics; existing analyses are backfilled on the next
   `POST /api/analyze` without re-running the full analysis.
5. Light / Dark / Auto all work, survive a reload, and show no flash of the wrong
   theme — including on a first visit with no cookie. Auto follows the OS and
   reacts to it changing live.
6. In dark mode the utility bar, footer, cards, badges, bias meter, and Clerk
   screens are all legible — no dark-on-dark, no light-on-light.
7. The card info icon opens a real tooltip on hover, on keyboard focus, and on
   tap, and closes on Escape.
8. Set Location, the Edition chevron, the newsletter band, Browser Extension, the
   hamburger, For You / Local / Blindspot, footer link columns, and social icons
   are all gone. No inert button remains on a reader-facing surface.

## Checks to run (§22)

- `npm run typecheck`
- `npm run lint`
- `npm run build` — required; routes, server modules, and config all change.

## Manual test steps

Apply the schema change **first**, in Supabase Dashboard → SQL Editor:

```sql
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

create index if not exists article_analyses_topics_idx
  on public.article_analyses using gin (topics);
```

Then paste the `list_home_articles` function from `supabase/schema.sql` and run it.

Backfill topics onto existing analyses (watch the `npm run dev` terminal — §17):

```bash
curl -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -H "x-SKEW-admin-secret: $SKEW_ADMIN_SECRET" \
  -d '{}'
```

Expect a `topicsBackfilled` count in the summary object.

Then, in the browser:

1. `http://localhost:3000` — click **Politics** in the rail. Grid filters, chip
   goes selected, URL becomes `/?topic=politics`. Click it again to clear.
2. `http://localhost:3000/?topic=nonsense` — unfiltered feed, no error.
3. Utility bar → **Dark**. Whole site flips. Hard-reload: still dark, no white
   flash. Check the footer and the utility bar specifically.
4. **Auto**, then flip the OS appearance (System Settings → Appearance). The site
   follows without a reload.
5. Sign out and hit `/news/<id>` in dark mode — the Clerk sign-in screen is dark.
6. Hover the `i` badge on a card, then Tab to it, then tap it on a narrow
   viewport. All three open the tooltip; Escape closes it.
7. Confirm the newsletter band is gone from `/news/<id>`, and that the header,
   footer, and utility bar contain no button that does nothing.
