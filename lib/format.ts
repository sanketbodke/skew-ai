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

/** 0–1 confidence to a whole percentage, e.g. `0.78` -> "78%". */
export function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

/** "negative" -> "Negative". Analysis labels are stored lowercase. */
export function titleCase(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
