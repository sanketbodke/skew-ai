import { timingSafeEqual } from "node:crypto";

/**
 * The AGENTS.md §18 cron guard for `GET /api/cron/pipeline`.
 *
 * Deliberately separate from `lib/api/admin-auth.ts`. §18 is explicit that the
 * cron route must **not** use `SKEW_ADMIN_SECRET`, and the two guards differ in
 * every respect that matters: a different secret, a different header
 * (`Authorization: Bearer …`, which is what Vercel sends), and a different threat
 * model — the admin secret is held by a human, `CRON_SECRET` by the platform.
 * Folding them into one function with a flag would invite passing the wrong one.
 *
 * `CRON_SECRET` is injected by Vercel on every cron request and must never be
 * added to `.env.local` (§18).
 *
 * Compared in constant time, with the length check first because
 * `timingSafeEqual` throws on mismatched buffer lengths.
 */
export function isCronAuthorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");

  if (!expected || !header) {
    return false;
  }

  const prefix = "Bearer ";

  if (!header.startsWith(prefix)) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(header.slice(prefix.length));

  if (expectedBytes.length !== providedBytes.length) {
    return false;
  }

  return timingSafeEqual(expectedBytes, providedBytes);
}

/**
 * Whether this request may run the cron pipeline.
 *
 * §18: "In local development, skip the secret check so the route can be tested
 * manually." The skip is gated on `NODE_ENV` and **announces itself** every time
 * it fires — an unprotected route that looks protected in the logs is worse than
 * one that is obviously open.
 */
export function allowCronRequest(request: Request): boolean {
  if (isCronAuthorized(request)) {
    return true;
  }

  if (process.env.NODE_ENV !== "production") {
    console.warn(
      "[cron] auth-skipped — development mode, CRON_SECRET not enforced. This request would be rejected in production.",
    );
    return true;
  }

  return false;
}
