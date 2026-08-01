/**
 * Display formatters. Locale and time zone are pinned so server-rendered markup
 * is deterministic — the machine's locale must never change the output.
 */

const PUBLISHED_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const FULL_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Jun 1, 2026" — used on article cards. */
export function formatPublishedDate(isoDate: string): string {
  return PUBLISHED_DATE.format(new Date(isoDate));
}

/** "Monday, June 1, 2026" — used in the utility bar. */
export function formatFullDate(date: Date): string {
  return FULL_DATE.format(date);
}

/**
 * Splits stored text into display blocks on blank lines, dropping empties.
 * Used for article bodies and for the summary, which the pipeline stores as one
 * text field but may write as several points.
 */
export function splitIntoBlocks(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

/** Average adult reading speed; the divisor behind the "n min read" estimate. */
const WORDS_PER_MINUTE = 200;

/**
 * "6 min read", derived from the article body — SKEW does not store a read
 * time. Always at least one minute, so empty text never reads "0 min read".
 */
export function formatReadTime(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min read`;
}

/** Signed sentiment score to one decimal place, e.g. `-0.32` -> "−0.32". */
export function formatSentimentScore(score: number): string {
  const value = score.toFixed(2);
  // A real minus sign; the hyphen reads as a dash next to the label.
  return score < 0 ? value.replace("-", "−") : `+${value}`;
}

/** 0–1 confidence to a whole percentage, e.g. `0.78` -> "78%". */
export function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

/** "negative" -> "Negative". Analysis labels are stored lowercase. */
export function titleCase(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
