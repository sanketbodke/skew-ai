"use client";

import { useSyncExternalStore } from "react";

import {
  isTheme,
  THEME_COOKIE,
  type ResolvedTheme,
  type Theme,
} from "@/lib/theme";

/**
 * Theme state for the whole site.
 *
 * Stored in a cookie, not `localStorage`, and that is the load-bearing choice:
 * the server can read a cookie, so `app/layout.tsx` renders the right class on
 * `<html>` in the original HTML. No blocking inline script, no flash of the
 * wrong theme, no hydration mismatch to suppress.
 *
 * "Auto" is stored as the *absence* of the cookie. `globals.css` follows
 * `prefers-color-scheme` whenever no class is present, so the default needs no
 * cookie, no JavaScript, and no server knowledge at all — it is correct on the
 * first paint of a first visit, which is the case a cookie alone cannot cover.
 *
 * A module-level store read through `useSyncExternalStore` rather than a context
 * provider. The theme genuinely is external state — it lives in a cookie, in the
 * OS colour-scheme setting, and as a class on `<html>` — and this is the hook
 * built for that, with no mount effect calling `setState`.
 *
 * Hand-rolled rather than `next-themes` because the package is not in the
 * AGENTS.md §6 stack list and the job is this file.
 */

export type { ResolvedTheme, Theme } from "@/lib/theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Fired by `setTheme` so every subscriber in this tab re-reads the store. */
const THEME_EVENT = "skew:themechange";

/** A year. The preference should outlive the session that set it. */
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export interface ThemeState {
  /** The stored preference, including "system". */
  theme: Theme;
  /** What is actually on screen right now. */
  resolvedTheme: ResolvedTheme;
}

/**
 * Reads the preference from the cookie. No cookie means "system" — see the
 * module comment; that absence is the default, not a missing value.
 */
function readCookieTheme(): Theme {
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`),
  );
  const value = match ? decodeURIComponent(match[1]) : null;

  return isTheme(value) ? value : "system";
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function readState(): ThemeState {
  const theme = readCookieTheme();
  return {
    theme,
    resolvedTheme: theme === "system" ? systemTheme() : theme,
  };
}

/**
 * The server's snapshot, and the one used during hydration.
 *
 * "system" is right for hydration regardless of what the cookie says, because
 * nothing in the tree renders differently for it: the class on `<html>` comes
 * from the server, and the only consumers are the toggle's highlight and Clerk's
 * palette, both of which correct themselves on the first client snapshot without
 * anything visibly moving.
 *
 * Frozen because React compares snapshots by identity.
 */
const SERVER_STATE: ThemeState = Object.freeze({
  theme: "system",
  resolvedTheme: "light",
});

/**
 * The cached snapshot. `useSyncExternalStore` calls `getSnapshot` on every
 * render and re-renders whenever the identity changes, so this must only be
 * replaced when the value genuinely differs — returning a fresh object each time
 * would loop forever.
 *
 * Null until the first client read, because `readState` touches `document`.
 */
let cached: ThemeState | null = null;

const listeners = new Set<() => void>();

/**
 * Puts the explicit choice on `<html>`, or removes both classes for "system" so
 * the `prefers-color-scheme` rule in `globals.css` takes over again.
 *
 * Needed even though the server sets the same class: a toggle click must take
 * effect now, and the root layout does not re-render on a soft navigation. The
 * server and this agree because both read the same cookie.
 */
function applyToDocument(theme: Theme): void {
  const { classList } = document.documentElement;

  classList.toggle("dark", theme === "dark");
  classList.toggle("light", theme === "light");
}

/** Re-reads the world, and if anything moved, updates the DOM and the subscribers. */
function sync(): void {
  const next = readState();

  if (
    cached &&
    cached.theme === next.theme &&
    cached.resolvedTheme === next.resolvedTheme
  ) {
    return;
  }

  cached = next;
  applyToDocument(next.theme);

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const query = window.matchMedia(DARK_QUERY);

  // The OS switching only matters while the preference is "system"; `sync`
  // re-reads that each time, so an explicit Light/Dark choice is left alone.
  // Nothing needs to touch `<html>` in that case either — the CSS media query
  // has already repainted by the time this fires; the listener is here so the
  // toggle's highlight and Clerk's palette follow.
  query.addEventListener("change", sync);
  window.addEventListener(THEME_EVENT, sync);

  return () => {
    listeners.delete(listener);
    query.removeEventListener("change", sync);
    window.removeEventListener(THEME_EVENT, sync);
  };
}

function getSnapshot(): ThemeState {
  cached ??= readState();
  return cached;
}

function getServerSnapshot(): ThemeState {
  return SERVER_STATE;
}

export function setTheme(theme: Theme): void {
  // `SameSite=Lax` and no `Secure`: this is a display preference, readable by
  // both the server and this module by design, and it must also work over plain
  // HTTP in local development. Nothing about a reader is disclosed by it.
  document.cookie =
    theme === "system"
      ? // Expiring it is what restores "Auto" — the default is the absence.
        `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${THEME_COOKIE}=${theme}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;

  window.dispatchEvent(new Event(THEME_EVENT));
}

/**
 * `setTheme` is a module-level function, so it is already referentially stable —
 * there is nothing for `useCallback` to memoise.
 */
export function useTheme(): ThemeState & { setTheme: (theme: Theme) => void } {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return { ...state, setTheme };
}
