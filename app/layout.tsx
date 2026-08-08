import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Poppins } from "next/font/google";

import { ThemedClerkProvider } from "@/components/theme/themed-clerk-provider";
import { themeClassName, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

// Poppins is not a variable font on Google Fonts, so the weights used by the
// type scale (Regular/Medium/SemiBold/Bold) must be listed explicitly.
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SKEW",
  description: "Balanced news coverage, powered by AI.",
};

/**
 * Resolves the theme class for `<html>` from the cookie the toggle writes.
 *
 * Rendering this on the server is what makes the theme correct in the very first
 * byte of HTML — no blocking inline script, no flash, nothing to hydrate around.
 *
 * An empty string is the "Auto" case, and it is the default: `globals.css`
 * follows `prefers-color-scheme` whenever neither class is present, so a reader
 * who has never touched the toggle gets their OS theme with no cookie at all.
 */
async function themeClass(): Promise<string> {
  return themeClassName((await cookies()).get(THEME_COOKIE)?.value);
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${poppins.variable} ${await themeClass()} h-full antialiased`}
    >
      {/* Must sit inside <body>, not wrap <html>. It renders a context provider
          only, so the sticky-footer column is unaffected. Theme state needs no
          provider at all — see components/theme/use-theme.ts. */}
      <body className="min-h-full flex flex-col">
        <ThemedClerkProvider>{children}</ThemedClerkProvider>
      </body>
    </html>
  );
}
