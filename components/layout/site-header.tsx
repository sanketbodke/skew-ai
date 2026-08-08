import Link from "next/link";

import { HeaderAuth } from "@/components/layout/header-auth";
import { Logo } from "@/components/brand/logo";

/**
 * Home is the only reader-facing route, so it is the only thing in the nav.
 *
 * The reference comp also draws a hamburger and For You / Local / Blindspot.
 * Those surfaces are outside the SKEW scope (AGENTS.md §1) and were rendered as
 * inert buttons; a control that does nothing when clicked is worse than no
 * control, so they are gone rather than disabled.
 */
export function SiteHeader() {
  return (
    <header className="border-b border-divider bg-background">
      <div className="container-page flex h-16 items-center gap-6">
        <Link href="/" className="shrink-0">
          <Logo size="sm" align="start" />
          <span className="sr-only">SKEW News home</span>
        </Link>

        <nav className="hidden h-full items-center gap-6 md:flex">
          <Link
            href="/"
            aria-current="page"
            className="relative flex h-full items-center text-body-md font-medium text-foreground"
          >
            Home
            {/* Sits on the header's bottom border, as in the reference. */}
            <span
              className="absolute inset-x-0 -bottom-px h-0.5 bg-foreground"
              aria-hidden
            />
          </Link>
        </nav>

        <div className="ml-auto flex items-center">
          <HeaderAuth />
        </div>
      </div>
    </header>
  );
}
