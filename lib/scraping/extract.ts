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
 * Chrome identified by tag or ARIA role. These are semantic — an element *is* a
 * `<nav>` or it is not — so they are removed outright.
 */
const STRUCTURAL_CHROME = [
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
].join(", ");

/**
 * Chrome guessed from class names. These are **substring** matches, which is
 * what makes them useful (they catch `site-nav`, `nav-bar`, `main-header`) and
 * also what makes them dangerous: they match any element whose class merely
 * contains the word, including page-level layout wrappers.
 *
 * NDTV is the case that proved it. Its homepage wraps everything in
 * `<div class="nav-stk_wr sticky">`, so `[class*="nav" i]` matched 157 elements
 * and removing them took **all 579 anchors** — 254 of them real articles — and
 * the source silently yielded zero candidates. The semantic `<nav>` element on
 * the same page correctly accounts for only 130.
 */
const FUZZY_CHROME = [
  '[class*="nav" i]',
  '[class*="footer" i]',
  '[class*="header" i]',
  '[class*="menu" i]',
  '[class*="subscribe" i]',
  '[class*="newsletter" i]',
].join(", ");

/**
 * The share of a page's remaining links a class-matched element may hold before
 * it is treated as a layout wrapper rather than as chrome.
 *
 * Real chrome holds a minority of a homepage's links — a nav bar has a few
 * dozen against hundreds of story cards. Anything holding more than this is
 * wrapping the content, whatever its class says.
 */
const MAX_CHROME_ANCHOR_SHARE = 0.4;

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

  $(STRUCTURAL_CHROME).remove();

  // Count after the structural pass so the share is measured against the links
  // actually in contention, not against nav links already gone.
  const anchorBudget = $("a[href]").length * MAX_CHROME_ANCHOR_SHARE;

  $(FUZZY_CHROME).each((_index, element) => {
    const candidate = $(element);

    // Skip wrappers. Removing one takes the whole homepage with it, and the
    // failure is silent — zero candidates reads identically to "this source
    // published nothing today".
    if (candidate.find("a[href]").length <= anchorBudget) {
      candidate.remove();
    }
  });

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
