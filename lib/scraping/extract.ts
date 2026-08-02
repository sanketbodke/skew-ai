import "server-only";

import * as cheerio from "cheerio";

import { normalizeUrl } from "@/lib/scraping/candidate-url";
import type { Source } from "@/lib/supabase/types";

/**
 * Homepage article link extraction (AGENTS.md §11).
 *
 * §11 is blunt about the failure mode: "do not collect every link". A news
 * homepage carries hundreds of anchors and only a fraction are story cards. This
 * module drops page chrome structurally (nav, header, footer, aside) and then
 * keeps only anchors that look like a headline.
 *
 * It returns the *raw* candidate list — filtering happens separately in
 * `candidate-url.ts` — so the run log can report "candidate links found" and
 * "candidates rejected before detail scrape" as the two distinct numbers §9
 * requires.
 */

/**
 * Chrome that never contains story cards. Removed before anchors are collected,
 * which is cheaper and more reliable than trying to exclude each anchor later.
 */
const CHROME_SELECTORS = [
  "script",
  "style",
  "noscript",
  "template",
  "nav",
  "header",
  "footer",
  "aside",
  "form",
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  '[role="search"]',
  '[aria-label*="navigation" i]',
  '[class*="nav" i]',
  '[class*="footer" i]',
  '[class*="header" i]',
  '[class*="menu" i]',
  '[class*="subscribe" i]',
  '[class*="newsletter" i]',
].join(", ");

/**
 * Minimum anchor text length for a link to count as a headline.
 *
 * Headlines are sentences; nav labels ("World", "More", "Watch Live") are not.
 * 25 characters separates the two reliably without needing a word list.
 */
const MIN_HEADLINE_LENGTH = 25;

/**
 * Extracts candidate story-card links from a source homepage.
 *
 * Same-origin only: §9 restricts scraping to the source's own homepage entry
 * page, and a news homepage links off-site constantly. Order is preserved
 * because homepages lead with their top stories, and the pipeline takes
 * candidates in order until it has enough valid articles.
 */
export function extractCandidateLinks(html: string, source: Source): string[] {
  const $ = cheerio.load(html);

  $(CHROME_SELECTORS).remove();

  const seen = new Set<string>();
  const candidates: string[] = [];

  $("a[href]").each((_index, element) => {
    const anchor = $(element);
    const href = anchor.attr("href");

    if (!href) {
      return;
    }

    const normalized = normalizeUrl(href, source.listing_url);

    if (normalized === null || seen.has(normalized)) {
      return;
    }

    // Whether the anchor reads like a story card rather than chrome. Two
    // accepted shapes, matching how news homepages are actually built: the
    // anchor's own text is a headline, or it wraps (or sits inside) a heading —
    // the common card pattern where the link text is empty because the headline
    // lives in a nested `<h3>`.
    const text = anchor.text().replace(/\s+/g, " ").trim();
    const isStoryCard =
      text.length >= MIN_HEADLINE_LENGTH ||
      anchor.find("h1, h2, h3, h4").length > 0 ||
      anchor.closest("h1, h2, h3, h4").length > 0;

    if (!isStoryCard) {
      return;
    }

    seen.add(normalized);
    candidates.push(normalized);
  });

  return candidates;
}
