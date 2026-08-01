import type { Metadata } from "next";
import {
  Bell,
  Bookmark,
  Calendar,
  ChartNoAxesCombined,
  CircleCheck,
  Clock,
  ExternalLink,
  Info,
  Menu,
  MoreHorizontal,
  Search,
  Share,
  SlidersHorizontal,
  Tag,
  User,
} from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { ArticleCard } from "@/components/news/article-card";
import { Badge } from "@/components/ui/badge";
import { BiasMeter } from "@/components/ui/bias-meter";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Design System · SKEW",
  description: "Tokens and UI primitives for SKEW.",
};

function Panel({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border border-border bg-background p-6",
        className,
      )}
    >
      <h2 className="text-caption font-semibold uppercase tracking-[0.08em]">
        {title}
      </h2>
      <div className="mt-4 border-t border-divider pt-5">{children}</div>
    </section>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-caption font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </p>
  );
}

const COLOR_GROUPS = [
  {
    group: "Primary",
    swatches: [
      { name: "Text Primary", hex: "#0D0D0F", className: "bg-foreground" },
      {
        name: "Text Secondary",
        hex: "#6B7280",
        className: "bg-muted-foreground",
      },
      { name: "Surface", hex: "#F6F6F6", className: "bg-surface" },
    ],
  },
  {
    group: "Semantic",
    swatches: [
      { name: "Left Bias", hex: "#B42318", className: "bg-bias-left" },
      { name: "Center", hex: "#E5E7EB", className: "bg-bias-center" },
      { name: "Right Bias", hex: "#1D4ED8", className: "bg-bias-right" },
    ],
  },
  {
    group: "Neutrals",
    swatches: [
      { name: "BG Primary", hex: "#FFFFFF", className: "bg-background" },
      { name: "BG Secondary", hex: "#F0F0F0", className: "bg-surface-strong" },
      { name: "Border", hex: "#E5E7EB", className: "bg-border" },
      { name: "Divider", hex: "#E5E7EB", className: "bg-divider" },
    ],
  },
];

const TYPE_SCALE = [
  {
    style: "H1",
    usage: "Page / Screen Title",
    size: "32px",
    weight: "Bold",
    leading: "1.2",
    className: "text-h1",
  },
  {
    style: "H2",
    usage: "Section Title",
    size: "24px",
    weight: "SemiBold",
    leading: "1.3",
    className: "text-h2",
  },
  {
    style: "H3",
    usage: "Card / Module Title",
    size: "20px",
    weight: "SemiBold",
    leading: "1.3",
    className: "text-h3",
  },
  {
    style: "H4",
    usage: "Subheading",
    size: "16px",
    weight: "Medium",
    leading: "1.4",
    className: "text-h4",
  },
  {
    style: "Body Large",
    usage: "Important content",
    size: "16px",
    weight: "Regular",
    leading: "1.6",
    className: "text-body-lg",
  },
  {
    style: "Body Medium",
    usage: "Body text",
    size: "14px",
    weight: "Regular",
    leading: "1.6",
    className: "text-body-md",
  },
  {
    style: "Body Small",
    usage: "Supporting text",
    size: "13px",
    weight: "Regular",
    leading: "1.6",
    className: "text-body-sm",
  },
  {
    style: "Caption",
    usage: "Labels, meta text",
    size: "11px",
    weight: "Regular",
    leading: "1.4",
    className: "text-caption",
  },
];

const ICONS = [
  { name: "Menu", Icon: Menu },
  { name: "Search", Icon: Search },
  { name: "Bookmark", Icon: Bookmark },
  { name: "Clock", Icon: Clock },
  { name: "Info", Icon: Info },
  { name: "Share", Icon: Share },
  { name: "External link", Icon: ExternalLink },
  { name: "Calendar", Icon: Calendar },
  { name: "Analytics", Icon: ChartNoAxesCombined },
  { name: "Tag", Icon: Tag },
  { name: "User", Icon: User },
  { name: "Bell", Icon: Bell },
  { name: "Filters", Icon: SlidersHorizontal },
  { name: "Check", Icon: CircleCheck },
  { name: "More", Icon: MoreHorizontal },
];

const SPACING = [4, 8, 16, 24, 32, 40, 64];

const SHADOWS = [
  { name: "Small", value: "0 1px 2px rgba(0,0,0,0.05)", className: "shadow-sm" },
  {
    name: "Medium",
    value: "0 4px 12px rgba(0,0,0,0.08)",
    className: "shadow-md",
  },
  {
    name: "Large",
    value: "0 12px 24px rgba(0,0,0,0.12)",
    className: "shadow-lg",
  },
];

const RADII = [
  { name: "Small", value: "4px", className: "rounded-sm" },
  { name: "Medium", value: "8px", className: "rounded-md" },
  { name: "Large", value: "12px", className: "rounded-lg" },
  { name: "Full", value: "9999px", className: "rounded-full" },
];

// Hover states cannot be captured in a static screenshot, so the "Hover"
// column forces each variant's hover classes.
const BUTTON_ROWS = [
  {
    label: "Primary",
    variant: "primary" as const,
    hoverClass: "bg-foreground/90",
  },
  {
    label: "Secondary",
    variant: "secondary" as const,
    hoverClass: "bg-surface",
  },
  { label: "Text", variant: "text" as const, hoverClass: "text-accent" },
];

export default function DesignSystemPage() {
  return (
    <main className="flex-1 bg-surface py-10">
      <div className="container-page flex flex-col gap-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6">
            <Panel title="Brand">
              <div className="flex justify-center py-6">
                <Logo withTagline />
              </div>
            </Panel>

            <Panel title="Colors">
              <div className="flex flex-col gap-6">
                {COLOR_GROUPS.map(({ group, swatches }) => (
                  <div key={group} className="flex flex-col gap-3">
                    <GroupLabel>{group}</GroupLabel>
                    <div className="flex flex-wrap gap-4">
                      {swatches.map((swatch) => (
                        <div key={swatch.name} className="w-20">
                          <div
                            className={cn(
                              "h-16 w-full rounded-md border border-border",
                              swatch.className,
                            )}
                          />
                          <p className="mt-2 text-caption uppercase text-muted-foreground">
                            {swatch.name}
                          </p>
                          <p className="text-caption text-muted-foreground">
                            {swatch.hex}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <div className="flex flex-col gap-6 lg:col-span-2">
            <Panel title="Typography">
              <div className="grid gap-8 md:grid-cols-[220px_1fr]">
                <div>
                  <GroupLabel>Font family</GroupLabel>
                  <p className="mt-3 text-h1">Poppins</p>
                  <p className="mt-3 text-body-md text-muted-foreground">
                    Poppins is a modern geometric sans-serif typeface that
                    ensures clarity and excellent readability.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] border-collapse text-left">
                    <thead>
                      <tr className="text-caption uppercase tracking-[0.08em] text-muted-foreground">
                        <th className="pb-3 font-semibold">Style</th>
                        <th className="pb-3 font-semibold">Size</th>
                        <th className="pb-3 font-semibold">Weight</th>
                        <th className="pb-3 font-semibold">Line height</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TYPE_SCALE.map((row) => (
                        <tr
                          key={row.style}
                          className="border-t border-divider align-baseline"
                        >
                          <td className="py-3 pr-4">
                            <span className={row.className}>{row.style}</span>
                            <span className="ml-3 text-body-sm text-muted-foreground">
                              {row.usage}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-body-sm">{row.size}</td>
                          <td className="py-3 pr-4 text-body-sm">
                            {row.weight}
                          </td>
                          <td className="py-3 text-body-sm">{row.leading}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Panel>

            <Panel title="UI Elements">
              <div className="flex flex-col gap-8">
                <div className="flex flex-col gap-4">
                  <GroupLabel>Buttons</GroupLabel>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] border-collapse text-left">
                      <thead>
                        <tr className="text-caption uppercase tracking-[0.08em] text-muted-foreground">
                          <th className="pb-3 font-semibold" />
                          <th className="pb-3 font-semibold">Default</th>
                          <th className="pb-3 font-semibold">Hover</th>
                          <th className="pb-3 font-semibold">Outline</th>
                          <th className="pb-3 font-semibold">Disabled</th>
                        </tr>
                      </thead>
                      <tbody>
                        {BUTTON_ROWS.map((row) => (
                          <tr key={row.label} className="border-t border-divider">
                            <td className="py-3 pr-4 text-body-sm text-muted-foreground">
                              {row.label}
                            </td>
                            <td className="py-3 pr-4">
                              <Button variant={row.variant}>Button</Button>
                            </td>
                            <td className="py-3 pr-4">
                              <Button
                                variant={row.variant}
                                className={row.hoverClass}
                              >
                                Button
                              </Button>
                            </td>
                            <td className="py-3 pr-4">
                              {row.variant === "text" ? (
                                <span className="text-body-sm text-muted-foreground">
                                  —
                                </span>
                              ) : (
                                <Button variant="outline">Button</Button>
                              )}
                            </td>
                            <td className="py-3">
                              {row.variant === "text" ? (
                                <span className="text-body-sm text-muted-foreground">
                                  —
                                </span>
                              ) : (
                                <Button variant={row.variant} disabled>
                                  Button
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  <GroupLabel>Chip / Category</GroupLabel>
                  <div className="flex flex-wrap gap-3">
                    <Chip>World Cup</Chip>
                    <Chip>IPL</Chip>
                    <Chip selected>Business &amp; Markets</Chip>
                    <Chip selected>More</Chip>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  <GroupLabel>Badges</GroupLabel>
                  <div className="flex flex-wrap gap-3">
                    <Badge>Neutral</Badge>
                    <Badge tone="left">Left</Badge>
                    <Badge tone="center">Center</Badge>
                    <Badge tone="right">Right</Badge>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  <GroupLabel>Bias meter</GroupLabel>
                  <BiasMeter left={25} center={50} right={25} showScale />
                </div>
              </div>
            </Panel>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Icons">
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-5 gap-6">
                {ICONS.map(({ name, Icon }) => (
                  <div
                    key={name}
                    className="flex flex-col items-center gap-2"
                    title={name}
                  >
                    <Icon className="size-6" aria-hidden />
                    <span className="sr-only">{name}</span>
                  </div>
                ))}
              </div>
              <p className="text-body-sm text-muted-foreground">
                Line style · 2px stroke · Rounded caps
              </p>
            </div>
          </Panel>

          <Panel title="Card example">
            <ArticleCard
              category="Politics"
              country="United States"
              title="Trump Sends Iran Revised Peace Proposal With Tougher Terms: Report"
              excerpt="The proposal includes stricter limits on uranium enrichment and enhanced verification measures."
              bias={{ left: 25, center: 50, right: 25 }}
              timeAgo="2h ago"
              readTime="12 min read"
            />
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Panel title="Spacing system">
            <div className="flex flex-col gap-4">
              <p className="text-body-sm text-muted-foreground">
                4px base unit
              </p>
              <div className="flex flex-wrap items-end gap-4">
                {SPACING.map((value) => (
                  <div key={value} className="flex flex-col items-center gap-2">
                    <div
                      style={{ width: value, height: value }}
                      className="rounded-sm bg-accent/20"
                    />
                    <span className="text-caption text-muted-foreground">
                      {value}px
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-body-sm text-muted-foreground">
                Consistent spacing scale based on a 4px base unit. Maps to
                Tailwind&apos;s <code>1 / 2 / 4 / 6 / 8 / 10 / 16</code> steps.
              </p>
            </div>
          </Panel>

          <Panel title="Grid system">
            <div className="flex flex-col gap-4">
              <div className="flex gap-[6px]" aria-hidden>
                {Array.from({ length: 12 }, (_, index) => (
                  <div key={index} className="h-28 flex-1 bg-accent/15" />
                ))}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-body-sm">
                <dt className="text-muted-foreground">Container</dt>
                <dd>1280px</dd>
                <dt className="text-muted-foreground">Columns</dt>
                <dd>12</dd>
                <dt className="text-muted-foreground">Gutter</dt>
                <dd>24px</dd>
                <dt className="text-muted-foreground">Margin</dt>
                <dd>24px</dd>
              </dl>
            </div>
          </Panel>

          <div className="flex flex-col gap-6">
            <Panel title="Shadows">
              <div className="flex flex-col gap-4">
                {SHADOWS.map((shadow) => (
                  <div key={shadow.name} className="flex items-center gap-4">
                    <div
                      className={cn(
                        "size-12 shrink-0 rounded-md bg-background",
                        shadow.className,
                      )}
                    />
                    <div>
                      <p className="text-body-md">{shadow.name}</p>
                      <p className="text-caption text-muted-foreground">
                        {shadow.value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Border radius">
              <div className="flex flex-col gap-4">
                {RADII.map((radius) => (
                  <div key={radius.name} className="flex items-center gap-4">
                    <div
                      className={cn(
                        "size-12 shrink-0 border border-border bg-background",
                        radius.className,
                      )}
                    />
                    <div>
                      <p className="text-body-md">{radius.name}</p>
                      <p className="text-caption text-muted-foreground">
                        {radius.value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>

        <footer className="rounded-lg bg-foreground px-6 py-8 text-background">
          <div className="flex flex-col items-center gap-4 text-center md:flex-row md:justify-between md:text-left">
            <Logo inverted className="items-center md:items-start" />
            <p className="text-body-sm text-background/70">
              Design System v1.0
            </p>
            <p className="text-body-sm text-background/70">
              Stay consistent. Stay unbiased.
            </p>
          </div>
        </footer>
      </div>
    </main>
  );
}
