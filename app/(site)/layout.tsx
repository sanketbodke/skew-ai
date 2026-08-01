import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { UtilityBar } from "@/components/layout/utility-bar";

/**
 * Chrome shared by the reader-facing pages. The topic rail is not shared — the
 * reference draws it on the home page only — so it lives in `page.tsx`.
 * `/design-system` lives outside this group so it stays a bare showcase.
 */
export default function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <UtilityBar />
      <SiteHeader />
      <main className="flex-1 bg-surface">{children}</main>
      <SiteFooter />
    </>
  );
}
