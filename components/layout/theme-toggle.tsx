"use client";

import { useTheme, type Theme } from "@/components/theme/use-theme";
import { cn } from "@/lib/utils";

/**
 * The `Theme: Light Dark Auto` control in the utility bar.
 *
 * "Auto" is the label for the `system` preference — the reference comp's wording
 * kept, mapped onto the value the store keeps.
 *
 * This is the only client component on the utility bar, which is why it is its
 * own file: the date and the edition label beside it stay server-rendered.
 */

const OPTIONS: ReadonlyArray<{ value: Theme; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="hidden items-center gap-2 md:flex">
      <span className="text-band-foreground/70">Theme:</span>
      {OPTIONS.map((option) => {
        const active = option.value === theme;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => setTheme(option.value)}
            className={cn(
              "cursor-pointer transition-colors hover:text-band-foreground",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-band-foreground",
              active
                ? "font-semibold text-band-foreground"
                : "text-band-foreground/70",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
