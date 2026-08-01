import Link from "next/link";

import { Logo } from "@/components/brand/logo";

/**
 * Auth screens get their own minimal chrome instead of the reader-facing
 * `(site)` layout — that header's Login control would point at the page you are
 * already on.
 */
export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 bg-surface px-6 py-16">
      <Link href="/">
        <Logo size="lg" align="center" />
        <span className="sr-only">SKEW News home</span>
      </Link>
      {children}
    </main>
  );
}
