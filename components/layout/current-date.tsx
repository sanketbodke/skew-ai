"use client";

import { useSyncExternalStore } from "react";

/**
 * Today's date, in the reader's own time zone.
 *
 * The utility bar used to render `formatFullDate(new Date())` straight from the
 * server, and `lib/format.ts` pins every formatter to UTC so server markup stays
 * deterministic. For a stored `published_at` that is right. For "today" it is
 * wrong: at 00:48 in Delhi the UTC date is still yesterday, so the bar read
 * "Saturday, August 8" to a reader whose own clock said Sunday the 9th. On
 * Vercel the server is UTC, so this is not a local-machine quirk — it would be
 * wrong in production for everyone east of Greenwich after their evening.
 *
 * `useSyncExternalStore` rather than `suppressHydrationWarning`: the clock is
 * genuinely external state, and this actually re-renders with the client value.
 * `suppressHydrationWarning` only silences the warning — the server's text stays
 * on screen, which is the exact string that is wrong here.
 *
 * `getSnapshot` deliberately reformats on every call instead of caching. It
 * returns a string, and React compares snapshots with `Object.is`, so equal
 * strings are treated as unchanged and there is no render loop — while a tab
 * left open across midnight still picks up the new date on its next render.
 */

// No `timeZone`, unlike `lib/format.ts` — the runtime's own zone is the point.
const LOCAL_FULL_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** Nothing to subscribe to: the value is read fresh on each render. */
const subscribe = () => () => {};

function getSnapshot(): string {
  return LOCAL_FULL_DATE.format(new Date());
}

export interface CurrentDateProps {
  /**
   * What the server rendered, used during hydration so the markup matches.
   * Replaced by the reader's local date on the first client snapshot.
   */
  fallback: string;
  className?: string;
}

export function CurrentDate({ fallback, className }: CurrentDateProps) {
  const value = useSyncExternalStore(subscribe, getSnapshot, () => fallback);

  return <span className={className}>{value}</span>;
}
