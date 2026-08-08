"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import posthog from "posthog-js";

/**
 * Error boundary for the site routes.
 *
 * `fetchWithRetry` rides out most transport blips, but retries reduce the
 * failure rate rather than removing it — a genuinely unreachable database still
 * throws, and without this the user gets a raw Next stack trace where the site
 * should be.
 *
 * Next requires an error boundary to be a Client Component. It must therefore
 * import nothing from `lib/supabase/` — those modules are `server-only` and
 * pulling one in here would fail the build.
 */
export default function SiteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    posthog.captureException(error);

    // The message is for whoever is debugging, not for the reader. Query
    // failures name internal functions ("getHomeArticles failed: …"), which is
    // useful in a terminal and noise-or-worse on a page (AGENTS.md §21).
    console.error("[site] render failed", error);
  }, [error]);

  return (
    <div className="container-page py-16">
      <h1 className="text-h2">Something went wrong</h1>

      <p className="mt-4 max-w-prose text-body-md text-muted-foreground">
        We could not load the news feed just now. This is usually a temporary
        connection problem — trying again often works.
      </p>

      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-body-md shadow-sm transition-colors hover:text-accent"
      >
        <RotateCcw className="size-4" aria-hidden />
        Try again
      </button>
    </div>
  );
}
