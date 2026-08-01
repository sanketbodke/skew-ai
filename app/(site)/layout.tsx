import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { TopicRail } from "@/components/layout/topic-rail";
import { UtilityBar } from "@/components/layout/utility-bar";

/**
 * Chrome shared by the reader-facing pages (home today, news details next).
 * `/design-system` lives outside this group so it stays a bare showcase.
 */
export default function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <UtilityBar />
      <SiteHeader />
      <TopicRail />
      <main className="flex-1 bg-surface">{children}</main>
      <SiteFooter />
    </>
  );
}
