/**
 * URL normalisation for **images**, as distinct from article URLs.
 *
 * `normalizeUrl` in `lib/scraping/candidate-url.ts` deliberately strips the
 * query string, because an article URL is a dedupe key and `?utm_source=x`
 * must not create a second copy of the same story.
 *
 * Applying that to an image URL destroys it. News image CDNs sign their URLs,
 * and the signature lives in the query string. Measured against the live CDNs:
 *
 *   …/3000.png?width=1200&…&s=17a75d998dd196858452f86e643cb5f4  → 200
 *   …/3000.png                                                   → 401
 *
 * That one difference accounted for every broken image on the site — Reuters
 * (403), The Guardian (401) and NPR (400) all sign or parameterise their
 * resizer URLs. BBC and Fox survived only because theirs happen to need no
 * parameters.
 *
 * These are two different jobs — one produces a dedupe key, the other a
 * fetchable asset — which is why this is a separate function rather than a
 * `preserveQuery` flag on the original. Do not merge them back together.
 */

/** Extensions that are never a real article image. */
const NON_PHOTO_EXTENSIONS = /\.(svg|gif|ico|bmp)$/i;

/**
 * Lazy-load and tracking placeholders. Sites commonly ship a tiny transparent
 * image as the initial `src`, swapping in the real one with JavaScript — saving
 * that would store a 1×1 pixel as the article's photograph.
 */
const PLACEHOLDER_HINTS = [
  "1x1",
  "blank.",
  "spacer.",
  "transparent.",
  "placeholder",
  "lazy-",
  "/pixel",
];

/**
 * Resolves an image reference to an absolute, fetchable URL, or `null`.
 *
 * The query string is preserved **verbatim**: not sorted, not re-encoded, not
 * filtered. The publisher's HMAC covers the exact string, so any tidying
 * invalidates it as surely as deleting it.
 */
export function normalizeImageUrl(href: string, base: string): string | null {
  const trimmed = href.trim();

  if (!trimmed) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(trimmed, base);
  } catch {
    return null;
  }

  // Rejecting every other scheme here is what stops a scraped `javascript:` or
  // `data:` value from ever reaching next/image (AGENTS.md §21).
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }

  if (NON_PHOTO_EXTENSIONS.test(url.pathname)) {
    return null;
  }

  const haystack = `${url.pathname}${url.search}`.toLowerCase();

  if (PLACEHOLDER_HINTS.some((hint) => haystack.includes(hint))) {
    return null;
  }

  // A fragment is never meaningful on an image and is not covered by the
  // signature, so dropping it is safe. `search` is left exactly as found.
  url.hash = "";
  url.host = url.host.toLowerCase();

  return url.toString();
}
