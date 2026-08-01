import Link from "next/link";
import { Menu } from "lucide-react";

import { HeaderAuth } from "@/components/layout/header-auth";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

/**
 * Only Home is a route today. The rest are reference-comp surfaces outside the
 * SKEW scope (AGENTS.md §1), rendered inert rather than linked to 404s.
 */
const NAV_ITEMS = ["For You", "Local", "Blindspot"];

export function SiteHeader() {
  return (
    <header className="border-b border-divider bg-background">
      <div className="container-page flex h-16 items-center gap-6">
        <button
          type="button"
          className="text-foreground transition-colors hover:text-accent"
        >
          <Menu className="size-5" aria-hidden />
          <span className="sr-only">Open menu</span>
        </button>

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
          {NAV_ITEMS.map((label) => (
            <button
              key={label}
              type="button"
              className="flex h-full items-center text-body-md text-muted-foreground transition-colors hover:text-foreground"
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <Button className="hidden sm:inline-flex">Subscribe</Button>
          <HeaderAuth />
        </div>
      </div>
    </header>
  );
}
