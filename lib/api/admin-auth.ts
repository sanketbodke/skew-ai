import { timingSafeEqual } from "node:crypto";

/**
 * The AGENTS.md §15 admin-secret guard, shared by every action route.
 *
 * §15 fixes the transport: the shared secret arrives as the `x-SKEW-admin-secret`
 * request header, never in the query string, and a missing or invalid value is a
 * `401`. Two routes now enforce that (`/api/scrape`, `/api/analyze`) and §18 adds
 * more, so the check lives here rather than being copied — a security check with
 * two implementations is a security check with two chances to drift.
 *
 * Compared in constant time. The length check comes first because
 * `timingSafeEqual` throws on mismatched buffer lengths — and length alone is
 * not a useful oracle for a secret of unknown length.
 */
export function isAuthorized(request: Request): boolean {
  const expected = process.env.SKEW_ADMIN_SECRET;
  const provided = request.headers.get("x-SKEW-admin-secret");

  if (!expected || !provided) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);

  if (expectedBytes.length !== providedBytes.length) {
    return false;
  }

  return timingSafeEqual(expectedBytes, providedBytes);
}
