import { ChevronRight } from "lucide-react";

import { Chip } from "@/components/ui/chip";

/** Reference topics. Following a topic is out of scope, so chips are inert. */
const TOPICS = [
  "World Cup",
  "IPL",
  "Social Media",
  "Business & Markets",
  "Health & Medicine",
  "Soccer",
  "Artificial Intelligence",
  "Arsenal FC",
  "Extreme Weather and Disasters",
  "Elections",
  "Climate",
  "Space",
];

export function TopicRail() {
  return (
    <div className="relative border-b border-divider bg-background">
      <div className="container-page no-scrollbar flex items-center gap-2 overflow-x-auto py-2.5">
        {TOPICS.map((topic) => (
          <Chip key={topic} variant="filled" className="shrink-0 whitespace-nowrap">
            {topic}
          </Chip>
        ))}
      </div>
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
