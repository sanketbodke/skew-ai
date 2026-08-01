import { ChevronDown, Globe } from "lucide-react";

import { formatFullDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const THEMES = ["Light", "Dark", "Auto"] as const;
/** Only the active theme is rendered emphasised; switching is out of scope. */
const ACTIVE_THEME = "Light";

function Divider() {
  return <span className="h-3 w-px bg-background/25" aria-hidden />;
}

/**
 * The dark strip above the header. Every control here sits outside the SKEW
 * scope (AGENTS.md §1), so it is presentation only — nothing is wired up.
 */
export function UtilityBar() {
  return (
    <div className="bg-foreground text-background">
      <div className="container-page flex h-9 items-center gap-4 text-caption">
        <div className="hidden items-center gap-4 md:flex">
          <button type="button" className="text-background/70 transition-colors hover:text-background">
            Browser Extension
          </button>
          <Divider />
          <div className="flex items-center gap-2">
            <span className="text-background/70">Theme:</span>
            {THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                className={cn(
                  "transition-colors hover:text-background",
                  theme === ACTIVE_THEME
                    ? "font-semibold text-background"
                    : "text-background/70",
                )}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-4">
          <span className="hidden text-background/70 sm:inline">
            {formatFullDate(new Date())}
          </span>
          <Divider />
          <button type="button" className="text-background/70 transition-colors hover:text-background">
            Set Location
          </button>
          <Divider />
          <button
            type="button"
            className="flex items-center gap-1.5 text-background/70 transition-colors hover:text-background"
          >
            <Globe className="size-3.5" aria-hidden />
            International Edition
            <ChevronDown className="size-3" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
