import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/nextjs";

type ClerkAppearance = ComponentProps<typeof ClerkProvider>["appearance"];

/**
 * Clerk restyled with the SKEW design tokens (app/globals.css) so the auth
 * screens and user menu read as part of the site.
 *
 * Values are literal hex codes rather than `var(--color-*)` because Clerk
 * resolves these outside the Tailwind theme layer — which is also why the dark
 * theme cannot come for free here the way it does for the rest of the site.
 * Every token that `.dark` overrides has to be restated below, and the two must
 * be kept in step.
 *
 * Variable names follow the v7 (Core 3) `Variables` type — v6 names like
 * `colorText` / `colorInputBackground` no longer exist.
 */

/** Shared between the two themes: shape and type, which do not vary. */
const SHARED_VARIABLES = {
  borderRadius: "0.375rem", // rounded-md, the Button radius
  fontFamily: "var(--font-poppins)",
  fontSize: "14px", // --text-body-md
} as const;

const SHARED_ELEMENTS = {
  // The design system draws surfaces with a border, not a drop shadow.
  card: "border border-border shadow-none",
  formButtonPrimary: "text-body-md font-medium",
  footerActionLink: "text-accent",
} as const;

export const clerkAppearanceLight: ClerkAppearance = {
  variables: {
    ...SHARED_VARIABLES,
    colorPrimary: "#0d0d0f", // --color-foreground, matches Button `primary`
    colorPrimaryForeground: "#ffffff", // --color-background
    colorForeground: "#0d0d0f", // --color-foreground
    colorMutedForeground: "#6b7280", // --color-muted-foreground
    colorMuted: "#f6f6f6", // --color-surface
    colorBackground: "#ffffff", // --color-background
    colorInput: "#ffffff", // --color-background
    colorInputForeground: "#0d0d0f", // --color-foreground
    colorBorder: "#e5e7eb", // --color-border
    colorRing: "#1d4ed8", // --color-accent, focus ring
    colorDanger: "#b42318", // --color-bias-left
  },
  elements: SHARED_ELEMENTS,
};

/** The `.dark` block's values, in the same order as the light set above. */
export const clerkAppearanceDark: ClerkAppearance = {
  variables: {
    ...SHARED_VARIABLES,
    colorPrimary: "#f2f2f4",
    colorPrimaryForeground: "#16161a",
    colorForeground: "#f2f2f4",
    colorMutedForeground: "#a1a1aa",
    colorMuted: "#0b0b0e",
    colorBackground: "#16161a",
    colorInput: "#0b0b0e",
    colorInputForeground: "#f2f2f4",
    colorBorder: "#2b2b33",
    colorRing: "#7aa2f7",
    colorDanger: "#f97066",
  },
  elements: SHARED_ELEMENTS,
};

export function clerkAppearanceFor(theme: "light" | "dark"): ClerkAppearance {
  return theme === "dark" ? clerkAppearanceDark : clerkAppearanceLight;
}

/**
 * Header-only overrides. The stock `UserButton` is a bare avatar, which reads as
 * an orphaned dot next to the Subscribe button — this turns it into an account
 * chip shaped like the `secondary` Button variant, with the name as the cue that
 * it is clickable.
 */
export const headerUserButtonAppearance: ClerkAppearance = {
  elements: {
    userButtonTrigger:
      "rounded-md border border-border bg-background px-2 py-1.5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    userButtonBox: "gap-2",
    userButtonAvatarBox: "size-7",
    // The name is the interactive affordance on desktop; the header is too tight
    // for it below `sm`, where the avatar alone carries the control.
    userButtonOuterIdentifier:
      "hidden text-body-md font-medium text-foreground sm:block",
    userButtonPopoverCard: "border border-border shadow-none",
  },
};
