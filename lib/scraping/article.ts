import "server-only";

import * as cheerio from "cheerio";

import type { RejectionReason } from "@/lib/pipeline/types";
import {
  getHostRules,
  isLikelyArticleUrl,
  normalizeUrl,
} from "@/lib/scraping/candidate-url";
import { normalizeImageUrl } from "@/lib/scraping/image-url";
import type { Source } from "@/lib/supabase/types";

/**
 * Article detail parsing, cleanup, and the §13 content gate.
 *
 * §13 is the quality bar for the whole product: everything downstream — the AI
 * analysis in §19, the embeddings in §20, the cards on the home page — reads
 * `raw_text`. A page dump that slips through here becomes a bad summary and a
 * meaningless bias score later, so this module errs toward rejecting.
 *
 * §16 puts it plainly: "It is better to insert fewer good articles than to
 * insert bad ones."
 *
 * Pure: takes HTML, returns data. No network, no database.
 */

/** §13: 3+ meaningful paragraphs is one of the two ways to pass the body gate. */
const MIN_PARAGRAPHS = 3;

/** §13: ...or 900+ meaningful characters after cleanup. */
const MIN_BODY_CHARS = 900;

/** Shorter than this and a block is a caption, a byline, or a button label. */
const MIN_BLOCK_CHARS = 40;

/** §13: a title this short is a section name, not a headline. */
const MIN_TITLE_CHARS = 20;

/** A published date beyond this is a parse artefact, not a scoop. */
const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;

export interface ParsedArticle {
  title: string;
  imageUrl: string;
  /** ISO-8601 UTC, matching how `lib/supabase/mappers.ts` normalises dates. */
  publishedAt: string;
  canonicalUrl: string | null;
  rawText: string;
}

export type ParseResult =
  | { ok: true; article: ParsedArticle }
  | { ok: false; reason: RejectionReason };

/**
 * Junk that survives structural removal — newsletter prompts, share widgets,
 * "most read" rails, and consent banners all render as ordinary paragraphs.
 */
const JUNK_BLOCK_PATTERNS: readonly RegExp[] = [
  /^(sign up|subscribe|newsletter|get the|join our|follow us|share this|read more|related|advertisement|advertise)/i,
  /^(most read|most viewed|most popular|trending now|load more|show more|see all)/i,
  /^(photo|image|picture|credit|caption|source|illustration|graphic|video)\s*[:|]/i,
  /^(copyright|©|all rights reserved)/i,
  /(accept all cookies|cookie policy|privacy policy|terms of service)/i,
  /^(by |published |updated |last modified |reporting by |editing by )/i,
  /^(watch|listen|download|play) (now|the|our|more)/i,
  // Standards/ethics boilerplate every wire service appends to its stories.
  /^our standards:/i,
  /(thomson reuters trust principles|trust principles, opens new tab)/i,
  // Staff biographies. §13 rejects bodies that are "mostly … bios" — these read
  // as ordinary prose, so they have to be matched on content, not structure.
  /\b(is an?|was an?) (award-winning |investigative |senior |chief |veteran )?(journalist|reporter|correspondent|columnist|editor|writer)\b/i,
  /\b(covers|has covered|reports on|joined reuters|joined npr|joined the bbc|at reuters, where)\b/i,
  /^(tips via email|contact|email|follow) /i,
];

/** Inline JS/CSS that leaked into the text layer (§13: no CSS class dumps). */
const CODE_LIKE_PATTERN = /[{};]\s*$|function\s*\(|var\s+[a-z_$]|\.css|@media|<\/?[a-z]+>/i;

/** §13: title is a category, section, show, program, or corporate page name. */
const GENERIC_TITLE_PATTERN =
  /^(home|news|latest|topics?|sections?|video|videos|watch|listen|live|shows?|podcasts?|programmes?|programs?|sport|sports|weather|search|about|contact|subscribe|newsletters?|error|page not found|access denied|not found)$/i;

/** Structural noise inside an article body container. */
const BODY_NOISE_SELECTORS = [
  "script",
  "style",
  "noscript",
  "template",
  "nav",
  "aside",
  "footer",
  "form",
  "iframe",
  "button",
  // Whole figures, not just captions — the image itself is read from og:image
  // off the undamaged document, so nothing of value is lost here.
  "figure",
  "figcaption",
  '[class*="author" i]',
  '[class*="byline" i]',
  '[data-testid*="author" i]',
  '[class*="standards" i]',
  '[class*="disclaimer" i]',
  '[class*="newsletter" i]',
  '[class*="subscribe" i]',
  '[class*="related" i]',
  '[class*="most-read" i]',
  '[class*="most-viewed" i]',
  '[class*="social" i]',
  '[class*="share" i]',
  '[class*="advert" i]',
  '[class*="promo" i]',
  '[class*="sponsor" i]',
  '[class*="trending" i]',
  '[class*="recirc" i]',
  '[class*="caption" i]',
  '[id*="newsletter" i]',
  '[data-testid*="ad" i]',
  '[aria-hidden="true"]',
].join(", ");

/** Fallback body containers, tried after the host's own selectors. */
const DEFAULT_BODY_SELECTORS = [
  "article",
  '[itemprop="articleBody"]',
  '[class*="article-body" i]',
  '[class*="story-body" i]',
  "main",
];

/**
 * What counts as a paragraph.
 *
 * Plain `<p>` is not enough: Reuters wraps each paragraph in
 * `<div data-testid="paragraph-N">` and the BBC uses
 * `<div data-component="text-block">`. Selecting only `p` on those sites finds
 * nothing, drops into the whole-container fallback, and produces exactly the
 * run-together wall of text §13 forbids.
 *
 * Nested matches (a wrapper div *and* a `<p>` inside it) yield identical text,
 * which the dedupe in `cleanBlocks` collapses.
 */
const PARAGRAPH_SELECTORS = [
  "p",
  "li",
  '[data-testid*="paragraph" i]',
  '[data-component="text-block"]',
  '[class*="paragraph" i]',
].join(", ");

/**
 * Parses one article detail page.
 *
 * Returns a typed rejection rather than throwing: a page failing the gate is a
 * normal, countable outcome of a run (§9 tallies rejection reasons), not an
 * error condition.
 */
export function parseArticle(
  html: string,
  url: string,
  source: Source,
): ParseResult {
  const $ = cheerio.load(html);

  const title = extractTitle($, source);

  if (title === null) {
    return { ok: false, reason: "generic-title" };
  }

  const canonicalUrl = extractCanonicalUrl($, url);

  // §13: reject when the canonical URL points at a listing/category/program
  // page — a strong signal the detail page is really a hub.
  if (canonicalUrl !== null && canonicalUrl !== url) {
    if (!isLikelyArticleUrl(canonicalUrl, source).ok) {
      return { ok: false, reason: "canonical-not-article" };
    }
  }

  const publishedAt = extractPublishedAt($);

  if (publishedAt === null) {
    return { ok: false, reason: "missing-date" };
  }

  if (Date.parse(publishedAt) > Date.now() + MAX_FUTURE_MS) {
    return { ok: false, reason: "future-date" };
  }

  const blocks = extractBodyBlocks($, source);
  const rawText = blocks.join("\n\n");

  // §13's two-way gate. The character path exists because some sources render a
  // whole story as a couple of long paragraphs.
  if (blocks.length < MIN_PARAGRAPHS && rawText.length < MIN_BODY_CHARS) {
    return { ok: false, reason: "thin-body" };
  }

  const imageUrl = extractImageUrl($, url);

  if (imageUrl === null) {
    return { ok: false, reason: "missing-image" };
  }

  return {
    ok: true,
    article: { title, imageUrl, publishedAt, canonicalUrl, rawText },
  };
}

/** og:title → `<h1>` → `<title>`, with the site-name suffix stripped. */
function extractTitle($: cheerio.CheerioAPI, source: Source): string | null {
  const raw =
    $('meta[property="og:title"]').attr("content") ??
    $("h1").first().text() ??
    $("title").text();

  if (!raw) {
    return null;
  }

  // "Headline | Reuters" and "Headline - BBC News" are both common.
  const title = collapse(raw).replace(/\s+[|–—-]\s+[^|–—-]{1,40}$/, "");

  if (
    title.length < MIN_TITLE_CHARS ||
    GENERIC_TITLE_PATTERN.test(title) ||
    title.toLowerCase() === source.name.toLowerCase()
  ) {
    return null;
  }

  return title;
}

function extractCanonicalUrl(
  $: cheerio.CheerioAPI,
  url: string,
): string | null {
  const href =
    $('link[rel="canonical"]').attr("href") ??
    $('meta[property="og:url"]').attr("content");

  return href ? normalizeUrl(href, url) : null;
}

/**
 * article:published_time → JSON-LD `datePublished` → date meta → `<time>`.
 *
 * JSON-LD is wrapped in try/catch and handles `@graph` and array roots, because
 * malformed or unusually nested LD is common enough that a throw here would
 * lose otherwise-valid articles.
 */
function extractPublishedAt($: cheerio.CheerioAPI): string | null {
  const candidates: (string | undefined)[] = [
    $('meta[property="article:published_time"]').attr("content"),
    $('meta[name="article:published_time"]').attr("content"),
    findJsonLdDate($),
    $('meta[itemprop="datePublished"]').attr("content"),
    $('meta[name="date"]').attr("content"),
    $('meta[name="pubdate"]').attr("content"),
    $("time[datetime]").first().attr("datetime"),
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const parsed = new Date(candidate);

    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  return null;
}

function findJsonLdDate($: cheerio.CheerioAPI): string | undefined {
  let found: string | undefined;

  $('script[type="application/ld+json"]').each((_index, element) => {
    if (found !== undefined) {
      return;
    }

    const contents = $(element).text();

    if (!contents.trim()) {
      return;
    }

    try {
      found = findDatePublished(JSON.parse(contents));
    } catch {
      // Malformed LD on one node must not stop us reading the next.
    }
  });

  return found;
}

/** Walks arrays, `@graph`, and nested objects looking for `datePublished`. */
function findDatePublished(node: unknown): string | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findDatePublished(item);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }

  if (typeof node !== "object" || node === null) {
    return undefined;
  }

  const record = node as Record<string, unknown>;

  if (typeof record.datePublished === "string") {
    return record.datePublished;
  }

  for (const value of Object.values(record)) {
    if (typeof value === "object" && value !== null) {
      const found = findDatePublished(value);
      if (found !== undefined) {
        return found;
      }
    }
  }

  return undefined;
}

/**
 * og:image → twitter:image → the first sizeable image in the body.
 *
 * Uses `normalizeImageUrl`, **not** `normalizeUrl`: the latter strips the query
 * string, which is where these CDNs keep their auth signature. Sharing the
 * article-URL normaliser here is what broke Reuters, Guardian and NPR images —
 * see `lib/scraping/image-url.ts`.
 */
function extractImageUrl($: cheerio.CheerioAPI, url: string): string | null {
  const candidates: (string | undefined)[] = [
    $('meta[property="og:image"]').attr("content"),
    $('meta[property="og:image:url"]').attr("content"),
    $('meta[name="twitter:image"]').attr("content"),
    $('meta[name="twitter:image:src"]').attr("content"),
    $("article img[src]").first().attr("src"),
    $("main img[src]").first().attr("src"),
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const absolute = normalizeImageUrl(candidate, url);

    if (absolute !== null) {
      return absolute;
    }
  }

  return null;
}

/**
 * Extracts and cleans the article body into display blocks.
 *
 * The result is joined with `\n\n`, which is exactly what `splitIntoBlocks` in
 * `lib/format.ts` splits on when the details page renders `raw_text`.
 */
function extractBodyBlocks($: cheerio.CheerioAPI, source: Source): string[] {
  const selectors = [
    ...(getHostRules(source).bodySelectors ?? []),
    ...DEFAULT_BODY_SELECTORS,
  ];

  for (const selector of selectors) {
    const container = $(selector);

    if (container.length === 0) {
      continue;
    }

    // Clone so a failed attempt does not strip nodes the next selector needs.
    const scope = container.clone();
    scope.find(BODY_NOISE_SELECTORS).remove();

    const paragraphs = scope
      .find(PARAGRAPH_SELECTORS)
      .map((_index, element) => collapse($(element).text()))
      .get();

    const blocks = cleanBlocks(paragraphs);

    if (blocks.length >= MIN_PARAGRAPHS) {
      return blocks;
    }

    // §13: "Do not reject a page only because paragraph extraction returned one
    // paragraph." Fall back to the container's own text and re-split it.
    const recovered = cleanBlocks(splitLongText(collapseKeepingBreaks(scope.text())));

    if (recovered.length > blocks.length) {
      return recovered;
    }

    if (blocks.length > 0) {
      return blocks;
    }
  }

  return [];
}

/**
 * Splits a wall of text into paragraph-sized blocks — blank lines first, then
 * sentence boundaries grouped in threes (§13).
 */
function splitLongText(text: string): string[] {
  const byBlankLine = text
    .split(/\n\s*\n/)
    .map((block) => collapse(block))
    .filter(Boolean);

  if (byBlankLine.length > 1) {
    return byBlankLine;
  }

  // The `\s*` rather than `\s+` matters: stripping a source's markup often
  // leaves sentences butted together as "…new life in Europe.Those heading…",
  // which a whitespace-only split would run into one block.
  const sentences = collapse(text).split(/(?<=[.!?])\s*(?=["“'']?[A-Z])/);
  const blocks: string[] = [];

  for (let index = 0; index < sentences.length; index += 3) {
    const block = sentences.slice(index, index + 3).join(" ").trim();

    if (block) {
      blocks.push(block);
    }
  }

  return blocks;
}

/** Applies the §13 cleanup rules to candidate blocks, preserving order. */
function cleanBlocks(blocks: string[]): string[] {
  const seen = new Set<string>();

  return blocks
    .map(collapse)
    .filter((block) => {
      if (block.length < MIN_BLOCK_CHARS) {
        return false;
      }

      // Repeated navigation labels and duplicated rails.
      if (seen.has(block)) {
        return false;
      }

      // All-caps blocks are kickers, standfirsts, and section labels.
      if (block === block.toUpperCase() && /[A-Z]/.test(block)) {
        return false;
      }

      if (CODE_LIKE_PATTERN.test(block)) {
        return false;
      }

      if (JUNK_BLOCK_PATTERNS.some((pattern) => pattern.test(block))) {
        return false;
      }

      seen.add(block);
      return true;
    });
}

/**
 * Zero-width and bidi characters. Reuters sprinkles these through its body text
 * as a scraping watermark; left in, they corrupt `raw_text`, break the dedupe
 * comparison in `cleanBlocks`, and become junk tokens for the §19 analysis.
 */
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

/** Strips invisible characters and collapses all whitespace runs to spaces. */
function collapse(text: string): string {
  return text.replace(INVISIBLE_CHARS, "").replace(/\s+/g, " ").trim();
}

/** Collapses spaces and tabs but keeps blank lines, so blocks stay separable. */
function collapseKeepingBreaks(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
