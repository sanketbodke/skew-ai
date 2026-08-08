import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { TOPICS, type TopicSlug } from "@/lib/news/topics";
import { cn } from "@/lib/utils";

export interface TopicRailProps {
  /** The topic currently filtering the feed, or null for the full feed. */
  activeTopic: TopicSlug | null;
}

/**
 * The topic filter above the home grid.
 *
 * Links rather than buttons, because a topic is a URL: `/?topic=politics` is
 * shareable, survives a reload, and needs no client state. That is also why this
 * stays a server component.
 *
 * The whole vocabulary is rendered every time, not just the topics that happen
 * to have articles today. A rail that reshuffled between page loads would be
 * harder to use than one where a chip occasionally comes up empty — and the
 * empty result says so.
 *
 * No `+` affordance. The chips filter; they do not subscribe, and a `+` would
 * promise a feature that does not exist.
 */
export function TopicRail({ activeTopic }: TopicRailProps) {
  return (
    <div className="relative border-b border-divider bg-background">
      <nav
        aria-label="Filter by topic"
        className="container-page no-scrollbar flex items-center gap-2 overflow-x-auto py-2.5"
      >
        {TOPICS.map((topic) => {
          const active = topic.slug === activeTopic;

          return (
            <Link
              key={topic.slug}
              // Clicking the active chip clears the filter rather than
              // re-applying it — the only way back to the full feed without
              // reaching for the logo.
              href={active ? "/" : `/?topic=${topic.slug}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-body-sm transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                active
                  ? "border-transparent bg-foreground text-background"
                  : "border-transparent bg-surface-strong text-foreground hover:bg-divider",
              )}
            >
              {topic.label}
            </Link>
          );
        })}
      </nav>
      {/* Scroll affordance at the right edge; the rail itself scrolls with CSS. */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden items-center bg-linear-to-l from-background from-60% pl-8 pr-2 text-muted-foreground sm:flex"
        aria-hidden
      >
        <ChevronRight className="size-4" />
      </div>
    </div>
  );
}
