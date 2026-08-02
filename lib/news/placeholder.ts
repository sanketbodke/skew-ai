/**
 * Derives a visual identity for an article from its title.
 *
 * Used when an article's image cannot be loaded — the source published none, or
 * the CDN URL has expired. Rather than a broken image box or one grey icon on
 * every card, each article gets a stable topic glyph and colour pair.
 *
 * Pure and dependency-free: no React, no DOM, no database. That is deliberate —
 * `components/news/article-image.tsx` is a Client Component, so anything it
 * imports must be safe to bundle for the browser.
 *
 * Nothing here is written to the database. The placeholder is derived at render
 * time, so it costs no storage, needs no licensing, and cannot itself 404.
 */

export type ArticleTopic =
  | "politics"
  | "conflict"
  | "climate"
  | "business"
  | "health"
  | "sport"
  | "tech"
  | "general";

/**
 * Keyword → topic, first match wins.
 *
 * Ordered by specificity rather than alphabetically: "election" should read as
 * politics even in a story that also says "market". This is a presentational
 * hint for a fallback panel, not a classification anyone acts on — the AI
 * analysis in `article_analyses` is the real signal.
 */
const TOPIC_KEYWORDS: ReadonlyArray<readonly [ArticleTopic, readonly string[]]> = [
  [
    "conflict",
    ["war", "strike", "attack", "troops", "military", "bomb", "killed", "shooting", "gaza", "ukraine", "hostage", "missile"],
  ],
  [
    "politics",
    ["election", "senate", "congress", "parliament", "president", "minister", "vote", "campaign", "policy", "immigration", "court", "law", "ice ", "deport"],
  ],
  [
    "climate",
    ["climate", "wildfire", "drought", "flood", "hurricane", "storm", "heat", "emissions", "weather", "earthquake", "nuclear power"],
  ],
  [
    "business",
    ["market", "stocks", "economy", "inflation", "trade", "tariff", "bank", "earnings", "shares", "oil", "company"],
  ],
  [
    "health",
    ["health", "hospital", "virus", "disease", "vaccine", "outbreak", "patients", "doctors", "cancer", "drug"],
  ],
  [
    "sport",
    ["match", "league", "cup", "olympic", "coach", "tournament", "season", "player", "football", "soccer", "cricket"],
  ],
  [
    "tech",
    ["ai ", "artificial intelligence", "software", "chip", "startup", "app", "data", "cyber", "robot", "tech"],
  ],
];

/**
 * Colour pairs for the fallback gradient, as CSS colour values.
 *
 * Muted on purpose. The panel sits where a photograph would, and a saturated
 * block would pull more attention than the headline beside it.
 */
const PALETTE: ReadonlyArray<{ from: string; to: string }> = [
  { from: "#e2e8f0", to: "#cbd5e1" },
  { from: "#e7e5e4", to: "#d6d3d1" },
  { from: "#e0e7ff", to: "#c7d2fe" },
  { from: "#fae8e8", to: "#f5d0d0" },
  { from: "#dcfce7", to: "#bbf7d0" },
  { from: "#fef3c7", to: "#fde68a" },
];

export interface ArticleVisual {
  topic: ArticleTopic;
  from: string;
  to: string;
}

/**
 * FNV-1a. Small, stable, and — unlike `Math.random` or anything time-based —
 * gives the same article the same colours on every render, including between
 * server and client. A mismatch there would be a hydration error.
 */
function hash(value: string): number {
  let result = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }

  return result >>> 0;
}

/** Picks the topic and a deterministic colour pair for one article title. */
export function describeArticleVisual(title: string): ArticleVisual {
  const haystack = ` ${title.toLowerCase()} `;

  const topic =
    TOPIC_KEYWORDS.find(([, keywords]) =>
      keywords.some((keyword) => haystack.includes(keyword)),
    )?.[0] ?? "general";

  const { from, to } = PALETTE[hash(title) % PALETTE.length];

  return { topic, from, to };
}
