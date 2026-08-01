# Prompt: Clerk Authentication (SKEW)

## Goal

Add Clerk authentication to SKEW:

- `@clerk/nextjs` v7 installed and wired through `ClerkProvider` in the root layout.
- `proxy.ts` (Next.js 16's renamed middleware) running `clerkMiddleware()`.
- Dedicated auth routes: `/sign-in/[[...sign-in]]` and `/sign-up/[[...sign-up]]`.
- `/news/[id]` gated — signed-out readers are redirected to `/sign-in` and returned
  to the article after signing in. Home (`/`) stays fully public.
- The header's existing inert `Login` button becomes real: signed-out → link to
  `/sign-in`; signed-in → Clerk `<UserButton />`.
- Clerk UI restyled to the SKEW design tokens so the auth screens and user menu
  look native to the site.

Auth only. No Supabase user sync, no webhooks, no organizations, no billing, no
protected API routes (action routes stay on `x-SKEW-admin-secret`, AGENTS.md §15).

## Skills read

- `.agents/skills/clerk/SKILL.md` — router. Version table: `@clerk/nextjs` v7+ is
  **current SDK (Core 3)**, so every `> Core 2 ONLY` callout in the sub-skills is
  skipped. Routed to `clerk-setup` and `clerk-nextjs-patterns`.
- `clerk-setup` — framework detection (Next.js), `ClerkProvider` **must sit inside
  `<body>`**, `proxy.ts` for Next.js 16 (`middleware.ts` only for ≤15), Node ≥
  20.9.0, never expose `CLERK_SECRET_KEY`, appearance/theme guidance. No
  `components.json` in this repo → the shadcn theme package (`@clerk/ui`) is **not**
  required; the token mapping below uses the built-in `appearance` API instead.
- `clerk-nextjs-patterns` — server (`await auth()` from `@clerk/nextjs/server`) vs
  client (`useAuth`/`useUser` from `@clerk/nextjs`); `isAuthenticated` replaces the
  `!!userId` check in Core 3; `<Show when="signed-in|signed-out">` replaces
  `<SignedIn>`/`<SignedOut>`; pitfall table (missing `await`, wrong import path,
  matcher must include API routes).
  - `references/server-vs-client.md`
  - `references/middleware-strategies.md` — public-first vs protected-first matcher.
- Live docs (checked, not recalled):
  - `https://clerk.com/docs/nextjs/getting-started/quickstart`
  - `https://clerk.com/docs/reference/nextjs/clerk-middleware` — confirms
    **`proxy.ts` for Next.js 16+**, the recommended `config.matcher` (now including
    `'/__clerk/(.*)'`), and that **`createRouteMatcher()` is deprecated in v7** in
    favour of resource-based checks "as close to the resource as possible". This
    prompt follows that guidance: `proxy.ts` stays a bare `clerkMiddleware()` and
    `/news/[id]` protects itself.
- `node_modules/next/dist/docs/` — verified against these docs, not memory
  (Next 16.2.12):
  - `01-app/01-getting-started/16-proxy.md` — "Starting with Next.js 16, Middleware
    is now called Proxy." `proxy.ts` lives in the project root, same level as `app`.
  - `01-app/03-api-reference/03-file-conventions/proxy.md` — the `middleware` file
    convention is **deprecated**; single file, default or named `proxy` export.
  - `01-app/03-api-reference/03-file-conventions/page.md` — `params` is a `Promise`.
- AGENTS.md — §1 (scope: "Clerk authentication"), §5 (layer separation; auth UI is
  Website layer), §14/§15 (API method + admin-secret rules — untouched here), §21
  (env var table, server/client boundaries, TypeScript standards, no `any`), §22 (checks).

## Existing code inspected

- `package.json` — Next `16.2.12`, React `19.2.4`, TypeScript, Tailwind v4. **No
  Clerk package installed yet.** No `components.json` (shadcn not initialised; the
  UI primitives are hand-rolled).
- `.env.local` — already contains `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
  `CLERK_SECRET_KEY`. The four Clerk URL vars from AGENTS.md §21 are **missing**.
- No `.env.example` exists, though AGENTS.md §21 names it the canonical list.
- No `proxy.ts` / `middleware.ts` anywhere.
- `app/layout.tsx` — root layout; Poppins via `next/font/google` exposed as
  `--font-poppins`; `<html className="… h-full antialiased">`,
  `<body className="min-h-full flex flex-col">`. Nothing wraps `children` today.
- `app/(site)/layout.tsx` — `UtilityBar` → `SiteHeader` → `<main className="flex-1
  bg-surface">` → `SiteFooter`.
- `app/(site)/page.tsx`, `app/(site)/news/[id]/page.tsx`, `app/design-system/page.tsx`
  — all Server Components reading from `lib/news/*` mock modules.
- `components/layout/site-header.tsx` — Server Component. Ends with:
  `<Button className="hidden sm:inline-flex">Subscribe</Button>` and
  `<Button variant="secondary">Login</Button>` — both inert today. **Login is the
  hook-up point.** `Subscribe` stays inert (out of scope, AGENTS.md §1).
- `components/ui/button.tsx` — `primary | secondary | outline | text`; secondary =
  `border border-border bg-background text-foreground hover:bg-surface`; base =
  `rounded-md px-6 py-2.5 text-body-md font-medium`. Plain `<button>`, **no
  `'use client'`** — so it cannot be handed to a Clerk client component as a cloned
  child with an injected `onClick`. Use a styled `next/link` instead (see below).
- `components/brand/logo.tsx` — `<Logo size align />`, used by the header.
- `app/globals.css` — Tailwind v4 `@theme` tokens. Values needed for the Clerk
  appearance mapping: `--color-foreground #0d0d0f`, `--color-background #ffffff`,
  `--color-muted-foreground #6b7280`, `--color-border #e5e7eb`,
  `--color-surface #f6f6f6`, `--color-accent #1d4ed8`. Also `container-page`
  (max-width 1280 / 24px gutters) and the `text-*` type scale.

## Decisions and assumptions

1. **Current SDK (Core 3).** Install `@clerk/nextjs@^7` (latest `7.6.4`). All Core 2
   patterns are ignored: use `isAuthenticated`, `<Show>`, `await auth()`.
2. **`proxy.ts`, not `middleware.ts`.** Next 16 renamed the convention and Clerk's
   own reference says `proxy.ts` for 16+. A `middleware.ts` would still run but is
   deprecated and logs a warning.
3. **No `createRouteMatcher`.** Deprecated in v7. `proxy.ts` exports a bare
   `clerkMiddleware()` (session hydration only) and `/news/[id]` performs its own
   check. This keeps the gate next to the resource, so it cannot be bypassed by a
   future direct call to the article loader.
4. **Gate scope = `/news/[id]` only** (user decision). `/`, `/design-system`, the
   auth routes, and all static assets stay public. Home article cards still link to
   `/news/{id}`; a signed-out click lands on `/sign-in` and bounces back after auth.
5. **Dedicated auth pages, no modal** (user decision). Optional catch-all segments
   (`[[...sign-in]]`) are required by Clerk so it can render its own sub-steps
   (factor-two, SSO callback, verification) under the same path.
6. **Auth pages live in a new `(auth)` route group** with their own minimal layout —
   centered card, `Logo` linking home, `bg-surface`. Reusing `(site)` would render a
   header whose Login button points at the page you are already on.
7. **Token-matched appearance** (user decision) via a single shared
   `lib/clerk-appearance.ts` consumed by `ClerkProvider`. Mapping is limited to
   Clerk `variables` plus a couple of `elements` overrides — no wholesale CSS
   rewrite, no `@clerk/ui` install.
8. **`<Show>` over `useAuth()`** in the header so `SiteHeader` stays a Server
   Component and no new `'use client'` boundary is introduced.
9. Calling `await auth()` opts `/news/[id]` into dynamic rendering. That is expected
   for a gated page; the home page stays untouched and statically renderable.
10. `.env.example` is created now (AGENTS.md §21 calls it canonical) listing the
    whole variable table with empty values — Clerk rows real, later-phase rows
    documented. `CRON_SECRET` is listed as Vercel-injected and **must not** be added
    to `.env.local`.

## Files likely to change

**New**

- `proxy.ts` — root-level, `clerkMiddleware()` + matcher.
- `lib/clerk-appearance.ts` — typed Clerk `appearance` object built from SKEW tokens.
- `app/(auth)/layout.tsx` — minimal centered chrome for auth screens.
- `app/(auth)/sign-in/[[...sign-in]]/page.tsx` — `<SignIn />` + metadata.
- `app/(auth)/sign-up/[[...sign-up]]/page.tsx` — `<SignUp />` + metadata.
- `components/layout/header-auth.tsx` — signed-out link / signed-in `<UserButton />`.
- `.env.example` — canonical env var list.

**Modified**

- `package.json` / `package-lock.json` — add `@clerk/nextjs`.
- `app/layout.tsx` — wrap `children` in `<ClerkProvider appearance={…}>` inside `<body>`.
- `app/(site)/news/[id]/page.tsx` — add the auth gate at the top of the component.
- `components/layout/site-header.tsx` — swap the inert `Login` button for `<HeaderAuth />`.
- `.env.local` — add the four Clerk URL variables.

## Implementation requirements

### 1. Install

```bash
npm install @clerk/nextjs
```

Confirm the resolved version is `7.x`. Node ≥ 20.9.0 is required.

### 2. Environment variables

Append to `.env.local` (keys already present stay untouched):

```
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/
```

Fallback URLs are only used when no `redirect_url` is present on the request, so
the gated-article bounce-back still wins.

Create `.env.example` mirroring AGENTS.md §21 — every variable name with an empty
value, grouped by concern, each with a one-line comment stating client-vs-server
exposure. `CRON_SECRET` is present with a comment saying Vercel injects it and it
must not go in `.env.local`. No real secrets in this file.

### 3. `proxy.ts` (project root)

```ts
import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
```

Matcher copied verbatim from the current Clerk reference — do not hand-edit the
regex. It must keep matching `/(api|trpc)(.*)` so later API routes get a session.
No route matching or `auth.protect()` here.

### 4. `lib/clerk-appearance.ts`

Export a single typed const (import the `Appearance` type from `@clerk/nextjs` —
if the type is not exported under that name, use `ComponentProps<typeof
ClerkProvider>["appearance"]`; do **not** fall back to `any`, AGENTS.md §21).

Map the SKEW tokens as literal hex values (Tailwind `@theme` vars are not visible
to Clerk's iframe-free DOM in a way we should depend on — pass them explicitly):

| Clerk variable | Value | Source token |
| --- | --- | --- |
| `colorPrimary` | `#0d0d0f` | `--color-foreground` (matches the primary button) |
| `colorText` | `#0d0d0f` | `--color-foreground` |
| `colorTextSecondary` / muted | `#6b7280` | `--color-muted-foreground` |
| `colorBackground` | `#ffffff` | `--color-background` |
| `colorInputBackground` | `#ffffff` | `--color-background` |
| `colorNeutral` | `#6b7280` | `--color-muted-foreground` |
| `colorDanger` | `#b42318` | `--color-bias-left` |
| `borderRadius` | `0.375rem` | `rounded-md`, the Button radius |
| `fontFamily` | `var(--font-poppins)` | root layout font variable |
| `fontSize` | `14px` | `--text-body-md` |

Use whichever of those variable names the installed v7 `appearance.variables` type
actually accepts — check the type, drop any it rejects rather than casting.

`elements` overrides, kept minimal:

- `card` / `rootBox` — remove Clerk's default drop shadow in favour of
  `border border-border`, so the card reads like the rest of the design system.
- `formButtonPrimary` — `bg-foreground text-background hover:bg-foreground/90`
  plus `text-body-md font-medium`, matching `Button` `primary`.
- `footerActionLink` — `text-accent`.

Anything beyond this is over-styling; stop there.

### 5. `app/layout.tsx`

`ClerkProvider` goes **inside `<body>`**, wrapping `children`:

```tsx
<body className="min-h-full flex flex-col">
  <ClerkProvider appearance={clerkAppearance}>{children}</ClerkProvider>
</body>
```

Keep the existing `html`/`body` classes and the Poppins setup exactly as they are —
`flex flex-col` on `body` must keep working, so `ClerkProvider` must not introduce a
wrapper element that breaks the column (it renders a context provider only; verify
the footer still pins to the bottom on a short page).

### 6. Auth routes

`app/(auth)/layout.tsx` — Server Component:

- Full-height centered column: `flex flex-1 flex-col items-center justify-center
  gap-8 bg-surface px-6 py-16`.
- `Logo` at the top wrapped in `<Link href="/">` with an `sr-only` "SKEW News home".
- Renders `children` beneath it. No `UtilityBar`, no `SiteHeader`, no `SiteFooter`.

`app/(auth)/sign-in/[[...sign-in]]/page.tsx`:

```tsx
import { SignIn } from "@clerk/nextjs";

export const metadata = { title: "Sign in · SKEW" };

export default function SignInPage() {
  return <SignIn />;
}
```

`app/(auth)/sign-up/[[...sign-up]]/page.tsx` — same shape with `SignUp` and
`title: "Sign up · SKEW"`.

Do not pass `routing`/`path` props; the env vars plus the catch-all segment are
enough, and hardcoding them fights the config.

### 7. Gate `/news/[id]`

At the top of the page component, before any article loading:

```tsx
import { auth } from "@clerk/nextjs/server";

const { isAuthenticated, redirectToSignIn } = await auth();
if (!isAuthenticated) {
  return redirectToSignIn({ returnBackUrl: `/news/${id}` });
}
```

Notes:

- `auth()` **must** be awaited (skill pitfall #1) and imported from
  `@clerk/nextjs/server`, never from `@clerk/nextjs`.
- `id` comes from the already-awaited `params` promise, so await `params` first.
- If `redirectToSignIn` turns out not to be callable from a Server Component in the
  installed version, fall back to Next's `redirect()`:
  `redirect(\`/sign-in?redirect_url=\${encodeURIComponent(\`/news/\${id}\`)}\`)`.
  Verify which one works before finalising — do not ship an untested branch.
- The gate runs before `notFound()` handling, so unauthenticated users cannot probe
  which article ids exist.

### 8. Header

New `components/layout/header-auth.tsx` — Server Component (no `'use client'`):

```tsx
import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";
```

- `<Show when="signed-in">` → `<UserButton />` (appearance inherited from the
  provider; set `userButtonAvatarBox` sizing only if the default clashes with the
  16px-tall header row).
- `<Show when="signed-out">` → a `next/link` to `/sign-in` styled with the same
  classes the `secondary` Button variant produces. Extract those classes rather than
  duplicating them by hand if a clean seam exists; otherwise copy them with a
  comment pointing at `components/ui/button.tsx`. Do **not** wrap `<Button>` in
  `<SignInButton>` — `Button` is not a Client Component and Clerk clones its child
  with an injected `onClick`.
- Reserve layout space so the header does not shift when Clerk resolves the session
  (fixed-width slot, roughly the width of the Login control).

`components/layout/site-header.tsx` — replace only the `<Button
variant="secondary">Login</Button>` line with `<HeaderAuth />`. The `Subscribe`
button, nav, menu icon and logo are unchanged.

## Security requirements

- `CLERK_SECRET_KEY` is server-only: it may appear in `.env.local` / `.env.example`
  and nowhere else. Never import it, log it, or reference it from a Client Component.
- Only `NEXT_PUBLIC_CLERK_*` values may reach browser code (AGENTS.md §21).
- `@clerk/nextjs/server` imports (`auth`, `clerkMiddleware`) must never appear in a
  file marked `'use client'`.
- No real key values in `.env.example`.
- `.env.local` stays git-ignored — confirm `.gitignore` covers it before committing.
- The auth gate lives in the page (server side). No client-side-only gating.
- Action routes keep using `x-SKEW-admin-secret`; do not add Clerk checks to them.

## Acceptance criteria

1. `@clerk/nextjs@^7` is in `package.json` dependencies.
2. `proxy.ts` exists at the project root, exports `clerkMiddleware()` as default and
   the documented matcher. No `middleware.ts` is created.
3. `ClerkProvider` is inside `<body>` in `app/layout.tsx` and receives the shared
   appearance object. The sticky-footer layout still works.
4. `/sign-in` and `/sign-up` render Clerk's components on the minimal `(auth)`
   chrome, styled with SKEW colors, radius and Poppins.
5. `/` renders for signed-out visitors exactly as before this change.
6. `/news/<id>` redirects a signed-out visitor to `/sign-in`; after signing in they
   land back on that same article, not on `/`.
7. `/news/<id>` renders normally for a signed-in user, unchanged visually.
8. The header shows a Login control when signed out and `<UserButton />` when signed
   in; signing out from the menu returns to a signed-out header.
9. `.env.local` contains the four Clerk URL vars; `.env.example` documents the full
   AGENTS.md §21 table with no real values.
10. No `any`, no `'use client'` added to `SiteHeader`, no unrelated refactors.

## Checks to run

```bash
npm run typecheck
npm run lint
npm run build
```

`build` is required — this change adds a root `proxy.ts`, a new route group, and
makes `/news/[id]` dynamic. Report the exact output; do not claim a pass without
running it (AGENTS.md §22).

Optionally, `npx clerk doctor` for an integration health check if the CLI is
available and already authenticated. Do not block on it.

## Manual test steps

Start the dev server and watch its terminal:

```bash
npm run dev
```

1. **Public home** — open `http://localhost:3000/` in a fresh/incognito window.
   Page renders; header shows `Subscribe` + `Login`.
2. **Gate** — click any article card. Expect a redirect to
   `http://localhost:3000/sign-in?redirect_url=…%2Fnews%2F<id>`.
3. **Styling** — the sign-in card sits centered under the SKEW logo, uses Poppins,
   a near-black primary button (`#0d0d0f`), `rounded-md` corners, and a bordered
   card without Clerk's default shadow.
4. **Sign up** — follow the "Sign up" link → `/sign-up`, create a test account, and
   complete email verification. Expect to land on `/news/<id>` — the article you
   clicked in step 2.
5. **Signed-in header** — the Login control is replaced by the Clerk avatar button.
   Open it; the menu shows Manage account / Sign out.
6. **Signed-in article** — reload `/news/<id>`; it renders with no redirect.
7. **Direct auth-page visit while signed in** — visit `/sign-in`; Clerk shows the
   already-signed-in state rather than a fresh form.
8. **Sign out** — use the user menu, then visit `/news/<id>` again. Expect the
   redirect from step 2 to reappear.
9. **Deep link** — paste `http://localhost:3000/news/<id>` into a fresh incognito
   window. Expect the sign-in redirect, and return to that article after signing in.
10. **Design system page** — `/design-system` still loads unauthenticated.

No curl commands apply: this change adds no API routes (AGENTS.md §17 applies to
scraping/analysis work).
