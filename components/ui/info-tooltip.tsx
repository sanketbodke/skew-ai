"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The `i` badge on an article card, and the explanation behind it.
 *
 * Replaces a `<span title="…">`, which looked interactive and was not: the
 * native tooltip never appears on touch, never appears on keyboard focus, and
 * takes about a second to appear on hover. This opens on all three.
 *
 * Hand-rolled rather than a Radix popover — no Radix package is installed, and
 * the AGENTS.md §6 stack does not list one. The behaviour needed here is small
 * enough to write correctly: hover, focus, click, Escape, outside click.
 *
 * Presentational only. It renders text it is handed and touches nothing else
 * (AGENTS.md §21).
 */

export interface InfoTooltipProps {
  /** The tooltip body. Also the button's accessible name. */
  label: string;
  className?: string;
}

export function InfoTooltip({ label, className }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    // `pointerdown`, not `click`: it fires before focus moves, so tapping
    // another card's badge closes this one rather than leaving two open.
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <span
      ref={containerRef}
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        // Toggling on click is what makes this work on touch, where there is no
        // hover to open it and no Escape key to close it.
        onClick={() => setOpen((current) => !current)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        className="cursor-pointer rounded-full bg-background/90 p-1 text-foreground shadow-sm transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Info className="size-3.5" aria-hidden />
        <span className="sr-only">{label}</span>
      </button>

      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          // Anchored to the badge's right edge and clamped to the viewport width
          // so a card at the right end of the grid does not push it off screen.
          className="absolute right-0 top-full z-10 mt-1.5 w-max max-w-[min(15rem,calc(100vw-2rem))] rounded-md border border-border bg-background px-2.5 py-1.5 text-caption leading-snug text-foreground shadow-md"
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
