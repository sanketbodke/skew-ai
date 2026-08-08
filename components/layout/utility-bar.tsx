import { Globe } from "lucide-react";

import { CurrentDate } from "@/components/layout/current-date";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { formatFullDate } from "@/lib/format";

/**
 * The dark strip above the header.
 *
 * Theme switching is the one real control here and lives in `ThemeToggle`, the
 * only client component on the bar — the date and the edition label stay
 * server-rendered. Browser Extension and Set Location were inert buttons for
 * surfaces outside the SKEW scope (AGENTS.md §1) and are gone; the edition label
 * keeps its globe but has lost the dropdown chevron, which promised a menu that
 * was never going to open.
 *
 * `bg-band` / `text-band-foreground` rather than `bg-foreground text-background`:
 * the old pair leant on the light palette inverting, and inverted the wrong way
 * once the dark theme flipped the tokens underneath it.
 */
export function UtilityBar() {
  return (
    <div className="bg-band text-band-foreground">
      <div className="container-page flex h-9 items-center gap-4 text-caption">
        <ThemeToggle />

        <div className="ml-auto flex items-center gap-4">
          {/* Shows the reader's date, not the server's — see CurrentDate. */}
          <CurrentDate
            fallback={formatFullDate(new Date())}
            className="hidden text-band-foreground/70 sm:inline"
          />

          <span className="h-3 w-px bg-band-foreground/25" aria-hidden />
          <span className="flex items-center gap-1.5 text-band-foreground/70">
            <Globe className="size-3.5" aria-hidden />
            International Edition
          </span>
        </div>
      </div>
    </div>
  );
}
