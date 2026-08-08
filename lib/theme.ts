/**
 * The theme contract, shared by the server and the browser.
 *
 * Deliberately *not* in `components/theme/use-theme.ts`. That file is
 * `"use client"`, and every export of a client module becomes a client
 * *reference* when a server component imports it — so `app/layout.tsx` reading
 * `THEME_COOKIE` from there got an opaque proxy instead of the string, looked up
 * a cookie by that proxy, found nothing, and silently rendered every reader the
 * light theme. Nothing about that fails to type-check; it only shows up in the
 * output.
 *
 * Anything both sides need lives here, with no directive and no imports.
 */

export type Theme = "light" | "dark" | "system";

/** What "system" actually resolved to. Never "system" itself. */
export type ResolvedTheme = "light" | "dark";

/**
 * Holds `light` or `dark` for an explicit choice.
 *
 * "Auto" is the *absence* of this cookie, not a value in it: `app/globals.css`
 * follows `prefers-color-scheme` whenever neither class is on `<html>`, so the
 * default costs no cookie and is correct on the first paint of a first visit —
 * the one case a cookie alone cannot cover.
 */
export const THEME_COOKIE = "skew-theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

/**
 * The class `<html>` should carry for a stored cookie value, or `""` for the
 * `prefers-color-scheme` default. Used by the server on first render and by the
 * client when the toggle is clicked, so the two can never disagree.
 */
export function themeClassName(value: string | undefined): string {
  return value === "dark" || value === "light" ? value : "";
}
