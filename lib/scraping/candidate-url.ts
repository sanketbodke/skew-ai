import "server-only";

import type { RejectionReason } from "@/lib/pipeline/types";
import type { Source } from "@/lib/supabase/types";

/**
 * Candidate URL filtering (AGENTS.md §12) and the canonical home of the §9
 * **non-article reject list**.
 *
 * Pure functions over strings — no network, no database, no Cheerio. Everything
 * here runs before a detail page is ever fetched, which is the point: §12 says
 * to filter candidates *before* scraping article detail pages, and every URL we
 * reject here is an Oxylabs request we do not pay for.
 *
 * The guiding rule is §12's: "If the candidate URL check is uncertain, use the
 * stricter choice and reject before detail scraping."
 */

/**
 * The §9 non-article reject list, as path patterns.
 *
 * §9 is explicit that this list is canonical and "when this list changes, update
 * it here only" — so no other module re-declares any of these. Patterns are
 * matched against the lowercased pathname.
 *
 * These are matched *before* the per-host accept patterns, so each one is
 * written to catch listing/hub pages without swallowing real articles. Note
 * `sections` matches only a section *landing* page (`/sections/politics`), not
 * NPR's `/sections/politics/2026/08/01/…`, which is a genuine article.
 */
export const NON_ARTICLE_PATTERNS: readonly RegExp[] = [
  // Corporate, support, legal, and commerce pages.
  /^\/(about|contact|help|support|faq|legal|privacy|terms|careers|jobs|advertise|advertising|press|corporate|sitemap|rss|feeds?)(\/|$)/,
  // Search pages.
  /^\/search(\/|$)/,
  // Newsletter and subscription pages.
  /^\/(subscribe|subscriptions?|newsletters?|membership|donate|support-us)(\/|$)/,
  // Shopping, product, and review pages.
  /^\/(shop|store|deals|coupons|products?|reviews?|shopping|buying-guides?)(\/|$)/,
  /\/(products?|reviews?|shopping)\//,
  // Topic, tag, author, and profile hubs.
  /\/(tags?|topics?|category|categories|authors?|profiles?|contributors?|people|staff|byline)\//,
  // Section landing pages — a section with nothing after it.
  /^\/sections?\/[^/]+\/?$/,
  // Shows, programmes, podcasts, and radio.
  /\/(shows?|programmes?|programs?|podcasts?|series|radio|iplayer|sounds)(\/|$)/,
  // Live pages and live blogs.
  /\/(live|live-news|liveblog|live-updates)(\/|$)/,
  // Video-, audio-, and gallery-only pages. §9 allows a video page that also
  // carries full article text, but §12 says to take the stricter choice.
  /\/(videos?|watch|listen|audio|gallery|galleries|slideshows?|photos|pictures|in-pictures)(\/|$)/,
  // Games and puzzles.
  /\/(games?|puzzles?|crosswords?|quiz|quizzes|sudoku|wordle)(\/|$)/,
  // Navigation and utility endpoints.
  /^\/(login|signin|sign-in|register|account|profile|preferences|settings)(\/|$)/,
];

/**
 * What a host's article URLs look like, and what extra hubs it publishes.
 *
 * Keyed by registered domain, and looked up from the source's **stored**
 * `listing_url` — so no source URL is hardcoded in scraping logic (§7). A host
 * with no entry falls back to `GENERIC_RULES`, which is deliberately strict, so
 * adding a source to Supabase without touching this file still behaves safely.
 */
export interface HostRules {
  /** A candidate must match one of these to reach detail scraping (§12). */
  articlePatterns: readonly RegExp[];
  /** Host-specific hubs on top of the shared reject list. */
  extraRejectPatterns?: readonly RegExp[];
  /** Preferred article-body containers for this host, tried in order (§11). */
  bodySelectors?: readonly string[];
}

/** Strict fallback for any host without a rule (§12: when uncertain, reject). */
const GENERIC_RULES: HostRules = {
  articlePatterns: [
    // Date-based article paths.
    /\/\d{4}\/\d{1,2}\/\d{1,2}\//,
    // Trailing numeric article id, with or without a .html suffix.
    /-\d{6,}(\.html?)?\/?$/,
    // A long story slug at least two segments deep.
    /^\/[^/]+\/(?:[a-z0-9]+-){4,}[a-z0-9]+\/?$/,
    /^\/[^/]+\/[^/]+\/(?:[a-z0-9]+-){4,}[a-z0-9]+\/?$/,
  ],
};

const HOST_RULES: Readonly<Record<string, HostRules>> = {
  // Reuters article slugs end in the publication date: /world/europe/slug-2026-08-01/
  "reuters.com": {
    articlePatterns: [/\/[a-z0-9-]+-\d{4}-\d{2}-\d{2}\/?$/],
    extraRejectPatterns: [/\/graphics\//, /\/lifestyle\/sports\//],
    bodySelectors: ['[data-testid="ArticleBody"]', "article"],
  },
  // NPR: /2026/08/01/nx-s1-1234/slug, also under /sections/<topic>/.
  "npr.org": {
    articlePatterns: [/\/\d{4}\/\d{2}\/\d{2}\/[^/]+/],
    extraRejectPatterns: [/^\/(programs|podcasts|series|people|music)(\/|$)/],
    bodySelectors: ["#storytext", '[data-testid="storytext"]', "article"],
  },
  // Fox News: /<section>/<long-slug>
  "foxnews.com": {
    articlePatterns: [/^\/[a-z0-9-]+\/(?:[a-z0-9]+-){3,}[a-z0-9]+\/?$/],
    extraRejectPatterns: [
      /^\/(shows|video|category|person|radio|games|live-news|weather|sports)(\/|$)/,
    ],
    bodySelectors: [".article-body", "article"],
  },
  // BBC: /news/articles/<id>, plus the legacy /news/<topic>-<digits> form.
  "bbc.com": {
    articlePatterns: [
      /^\/news\/articles\/[a-z0-9]+\/?$/,
      /^\/news\/[a-z-]*\d{7,}\/?$/,
    ],
    extraRejectPatterns: [
      /^\/(sport|weather|reel|travel|future|culture|worklife|food|business\/topic)(\/|$)/,
    ],
    bodySelectors: ['[data-component="text-block"]', "article", "main"],
  },
  // Guardian: /<section>/2026/aug/01/<slug>
  "theguardian.com": {
    articlePatterns: [/\/\d{4}\/[a-z]{3}\/\d{1,2}\/[a-z0-9-]+\/?$/],
    extraRejectPatterns: [/\/(ng-interactive|commentisfree\/series)\//],
    bodySelectors: ['[data-gu-name="body"]', "#maincontent", "article"],
  },

  // --- Indian publishers -------------------------------------------------
  // Every pattern below matches a URL observed on the publisher's own homepage,
  // fetched through Oxylabs with rendering on. None are from memory.

  // Times of India. Keyed by the full host: `registeredHost` only strips a
  // `www.` prefix, and this is a subdomain of indiatimes.com, not a www one.
  // Observed: /world/us/his-grandfather-paid-2200-…/articleshow/132786790.cms
  "timesofindia.indiatimes.com": {
    articlePatterns: [/\/articleshow\/\d+\.cms$/],
    extraRejectPatterns: [
      // Observed on the homepage and shaped almost like an article:
      // /world/middle-east/iran-us-war-live-updates-…/liveblog/132781111.cms
      /\/liveblog\//,
      /\/(videos|photos|web-stories|toiads_prebid)\//,
    ],
    bodySelectors: ["._s30J", "[data-articlebody]", "article"],
  },
  // Indian Express: /article/<section>[/<subsection>]/<slug>-<id>/
  // Observed: /article/india/power-politics-and-indias-place-…-10813701/
  //           /article/cities/delhi/nuh-live-samadhi-stunt-tragedy-…-10813037/
  "indianexpress.com": {
    articlePatterns: [
      /^\/article\/[a-z0-9-]+(\/[a-z0-9-]+)?\/[a-z0-9-]+-\d{6,}\/?$/,
    ],
    extraRejectPatterns: [
      /^\/(section|about|profile|videos|photos|web-stories)(\/|$)/,
    ],
    bodySelectors: [".story_details", "#pcl-full-content", "article"],
  },
  // NDTV: /<section>/<slug>-<id>. Direct fetches 403, so this host relies on
  // the rendered retry in lib/pipeline/scrape.ts.
  // Observed: /india-news/petrol-diesel-sales-in-india-rise-…-11856843
  "ndtv.com": {
    articlePatterns: [/^\/[a-z0-9-]+\/[a-z0-9-]+-\d{7,}\/?$/],
    extraRejectPatterns: [
      /^\/(video|videos|live-tv|photos|web-stories|education|cricket)(\/|$)/,
    ],
    bodySelectors: [".Art-exp_cn", '[itemprop="articleBody"]', "article"],
  },
};

/** `www.bbc.com` → `bbc.com`. Subdomain-tolerant host comparison. */
function registeredHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** The rules for a source, by the host of its stored `listing_url`. */
export function getHostRules(source: Source): HostRules {
  try {
    const host = registeredHost(new URL(source.listing_url).host);
    return HOST_RULES[host] ?? GENERIC_RULES;
  } catch {
    return GENERIC_RULES;
  }
}

/**
 * Absolutises and canonicalises a candidate `href`.
 *
 * Returns `null` for anything that is not an `http(s)` URL — `mailto:`,
 * `javascript:`, and `#` anchors all disappear here, which is also the first
 * line of the SSRF containment described in the prompt.
 *
 * The query string is dropped wholesale. None of the configured sources need one
 * to identify an article, and keeping them would let `?utm_source=…` variants of
 * the same story defeat the `articles.url` unique constraint.
 */
export function normalizeUrl(href: string, base: string): string | null {
  let url: URL;

  try {
    url = new URL(href, base);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }

  url.hash = "";
  url.search = "";
  url.host = url.host.toLowerCase();

  // Collapse a trailing slash so `/a/b` and `/a/b/` dedupe against each other.
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}

/** True when the path matches the §9 non-article reject list. */
export function isRejectedUrl(pathname: string): boolean {
  const path = pathname.toLowerCase();
  return NON_ARTICLE_PATTERNS.some((pattern) => pattern.test(path));
}

export type CandidateCheck =
  | { ok: true }
  | { ok: false; reason: RejectionReason };

/**
 * The §12 candidate check. Order matters and follows §9's pipeline: same host →
 * not a homepage → not on the reject list → host-specific hubs → must positively
 * match an article URL shape. Anything that falls through is rejected.
 */
export function isLikelyArticleUrl(
  url: string,
  source: Source,
): CandidateCheck {
  let candidate: URL;
  let sourceHost: string;

  try {
    candidate = new URL(url);
    sourceHost = registeredHost(new URL(source.listing_url).host);
  } catch {
    return { ok: false, reason: "url-not-article-shaped" };
  }

  if (registeredHost(candidate.host) !== sourceHost) {
    return { ok: false, reason: "cross-host" };
  }

  const path = candidate.pathname.toLowerCase();

  // §12: reject candidates that look like homepage URLs.
  if (path === "" || path === "/") {
    return { ok: false, reason: "url-not-article-shaped" };
  }

  if (isRejectedUrl(path)) {
    return { ok: false, reason: "in-reject-list" };
  }

  const rules = getHostRules(source);

  if (rules.extraRejectPatterns?.some((pattern) => pattern.test(path))) {
    return { ok: false, reason: "in-reject-list" };
  }

  if (!rules.articlePatterns.some((pattern) => pattern.test(path))) {
    return { ok: false, reason: "url-not-article-shaped" };
  }

  return { ok: true };
}
