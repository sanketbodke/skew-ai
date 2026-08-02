# Read-path resilience (transient Supabase failures)

## Goal

Stop a single dropped network request from taking down a whole page.

Today `getHomeArticles` throws on any Supabase transport failure, nothing
catches it, and the user gets a raw Next error screen instead of the site. Make
the read path survive the blips that an unreliable connection produces, and fail
gracefully when it genuinely cannot read.

**In scope:** retry for transient failures in the Supabase read path, route-level
error boundaries, and an empty/degraded state for the home grid.

**Out of scope:** the pipeline write path (`/api/scrape`, `/api/analyze` already
return typed failures and are triggered deliberately, not by a page view);
caching or revalidation strategy; §20 pgvector; §18 scheduler.

## Observed failure

Reproduced live, not theorised:

```
getHomeArticles failed: TypeError: fetch failed
  lib/supabase/queries/articles.ts (101:11) @ getHomeArticles
  app/(site)/page.tsx (14:20) @ Home
```

Diagnosis performed before writing this prompt:

- Supabase REST is reachable — `curl` returns `200`.
- Node's `fetch` to the same URL returns `200` in ~850ms.
- The home page returns `200` on three consecutive retries.
- DNS resolves the Supabase host to `64:ff9b::ac40:95f6` — the **NAT64**
  well-known prefix, i.e. an IPv6-only network path (local address `172.20.10.2`,
  a phone hotspot range).

So the request path works but is slow and intermittently drops. `TypeError: fetch
failed` is undici reporting a transport error, not a query or auth error — which
is why it carries no PostgREST message.

This is not exclusively a local-network problem. The same class of failure —
a dropped connection, a DNS hiccup, a cold Supabase connection — happens in
production too. The current code turns any of them into a full page crash.

## Existing code inspected

- `lib/supabase/queries/articles.ts:84-102` — `getHomeArticles` throws on
  `error`; the transport failure surfaces as a thrown `TypeError` from the
  supabase-js call itself, before `error` is ever populated.
- `lib/supabase/queries/articles.ts:112-133` — `getArticleDetailById`, same
  shape.
- `lib/supabase/server.ts` — `createServiceClient()` passes no `global.fetch`
  and no retry configuration. Confirmed: no retry logic anywhere.
- `app/(site)/page.tsx:14` — calls `getHomeArticles()` directly in the Server
  Component, unguarded.
- No `error.tsx` exists at any level — confirmed by search. Nothing catches a
  thrown render error, so Next falls back to the dev overlay / a bare 500.
- `components/news/news-card.tsx`, `article-card.tsx` — the card components the
  grid renders; unaffected by this change.

## Decisions and assumptions

1. **Retry at the client, not per call site.** Pass a wrapped `fetch` into
   `createClient`'s `global.fetch` option so every query in
   `lib/supabase/queries/` inherits the behaviour. Adding retry to each exported
   function would mean remembering it in every future query — including the §20
   ones.
2. **Retry transport failures only, never HTTP status codes.** A `TypeError`
   from `fetch` means the request never completed and is safe to repeat. A `4xx`
   or `5xx` is a real answer from PostgREST and must pass through untouched —
   retrying a `401` or a constraint violation just delays the error.
3. **Reads only.** Every write in this codebase goes through a route handler
   that already returns a typed failure and is triggered by an explicit
   `POST`, not a page view. Blind retry on a write risks a duplicate insert;
   the dedupe constraints would catch it, but the safe default is not to.
   Since the same client is shared, keep the retry count low (2 attempts) and
   transport-only, which cannot duplicate a request that never arrived.
4. **Exponential backoff with a short ceiling.** A page render is blocking a
   user, so the total added latency must stay under roughly a second:
   two retries at ~150ms and ~400ms.
5. **An error boundary is still required.** Retry reduces the failure rate; it
   does not eliminate it. `app/(site)/error.tsx` catches what gets through and
   offers a retry, rather than showing a stack trace.
6. **Empty is not an error.** If the query succeeds and returns no rows, the
   grid should say so plainly — that is the correct state before any analysis
   run, and it must not look like a crash.

## Files likely to change / add

| File | Change |
| --- | --- |
| `lib/supabase/fetch-with-retry.ts` (new) | Transport-only retry wrapper around `fetch`. No Supabase or Next imports; pure and unit-testable. |
| `lib/supabase/server.ts` | Pass the wrapper as `global.fetch` to `createClient`. |
| `app/(site)/error.tsx` (new) | Client error boundary for the site group, with a `reset()` retry button. |
| `app/(site)/page.tsx` | Render an explicit empty state when `getHomeArticles` returns no rows. |

## Implementation requirements

### `lib/supabase/fetch-with-retry.ts`

- Export `fetchWithRetry: typeof fetch`.
- Retry **only** when the underlying `fetch` rejects — never on a resolved
  `Response`, whatever its status.
- `MAX_ATTEMPTS = 3` (the original plus two retries); delays `[150, 400]` ms.
- Never retry when the caller's `AbortSignal` has already aborted — a cancelled
  request must stay cancelled.
- Rethrow the final error unchanged so the existing messages keep working.
- Log a single `console.warn` per retry naming the attempt, no URL query string
  (it carries the apikey).

### `lib/supabase/server.ts`

- Pass `global: { fetch: fetchWithRetry }` to `createClient`.
- Keep the existing `auth` options and the singleton, and keep `server-only`.
- Extend the module comment to say the client retries transport failures and
  explicitly not HTTP errors.

### `app/(site)/error.tsx`

- `"use client"` — Next requires it for an error boundary.
- Accepts `{ error, reset }`. Renders a short, plain message and a button
  calling `reset()`.
- Must **not** print `error.message` to the page: these messages can name
  internal query functions. Log it to the console instead, and show a fixed
  human sentence.
- Style with the existing design tokens used by the other components — no new
  colours or spacing scale.

### `app/(site)/page.tsx`

- When `getHomeArticles()` returns `[]`, render a short empty state instead of
  an empty grid ("No analyzed articles yet" plus a one-line hint).
- Do not add a try/catch here — the error boundary owns failures; this is only
  about the successful-but-empty case.

## Security requirements

- No credential in any retry log line, error boundary output, or rendered text
  (§21). The Supabase URL carries the apikey as a header, but query strings are
  still excluded from logs on principle.
- `lib/supabase/server.ts` keeps `server-only`; the retry wrapper introduces no
  browser-reachable import of it.
- The error boundary is a client component and must not import anything from
  `lib/supabase/`.

## Acceptance criteria

1. A simulated transport failure (first `fetch` call rejects, second succeeds)
   results in a successful page render, not an error.
2. A `401` or other HTTP error is **not** retried and surfaces immediately with
   its existing message.
3. An aborted request is not retried.
4. With Supabase genuinely unreachable, the home page renders the error boundary
   with a retry button — no stack trace, no raw message, no internal function
   name on screen.
5. With Supabase reachable and zero analyzed articles, the page renders the
   empty state, not the error boundary.
6. The 37 currently analyzed articles still render exactly as they do now.
7. Total added latency on the happy path is zero — no retry fires when the first
   attempt succeeds.
8. `npm run typecheck`, `npm run lint`, and `npm run build` pass.

## Checks to run

- `npm run typecheck`
- `npm run lint`
- `npm run build` (server modules and a new route file changed)

## Manual test steps

1. `npm run dev`, open `/` — the grid renders 37 articles as before.
2. Force the failure path: temporarily point `NEXT_PUBLIC_SUPABASE_URL` at an
   unroutable host in `.env.local`, reload `/`, and confirm the error boundary
   renders with a retry button and **no** stack trace. Restore the real value.
3. Confirm HTTP errors are not swallowed: temporarily set
   `SUPABASE_SERVICE_ROLE_KEY` to a wrong value, reload, and confirm the failure
   appears promptly rather than after three attempts' delay.
4. Confirm the empty state: run
   `select count(*) from article_analyses;` to note the current count, then view
   the page on a project with no analyzed rows (or temporarily filter the query)
   and confirm the empty message rather than an error.
5. Watch the dev-server terminal during a flaky-network reload — retry warnings
   should appear at most twice per failed request, and not at all on a healthy
   one.
