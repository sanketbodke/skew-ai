"use client";

import { ClerkProvider } from "@clerk/nextjs";

import { useTheme } from "@/components/theme/use-theme";
import { clerkAppearanceFor } from "@/lib/clerk-appearance";

/**
 * `ClerkProvider` with the appearance that matches the current theme.
 *
 * Clerk's `appearance` takes literal colour values, not `var(--color-*)`, so the
 * token override in `globals.css` cannot reach it — the sign-in card would stay
 * white on a dark site. This subscribes to the theme and hands Clerk the right
 * palette instead.
 *
 * A client component only because it needs `useTheme`. `ClerkProvider` itself
 * renders a context provider and nothing else, so the tree below it is
 * unaffected and server components still pass through as children.
 */
export function ThemedClerkProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { resolvedTheme } = useTheme();

  return (
    <ClerkProvider appearance={clerkAppearanceFor(resolvedTheme)}>
      {children}
    </ClerkProvider>
  );
}
