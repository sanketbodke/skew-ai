import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";

import { headerUserButtonAppearance } from "@/lib/clerk-appearance";
import { cn } from "@/lib/utils";

/**
 * Mirrors the `secondary` variant of components/ui/button.tsx. The link cannot
 * reuse `<Button>` itself because that renders a `<button>`, and it cannot be
 * wrapped in `<SignInButton>` because Clerk clones its child with an injected
 * onClick — which a Server Component element cannot receive.
 */
const LOGIN_LINK_CLASSES =
  "inline-flex items-center justify-center gap-2 rounded-md border border-border bg-background px-6 py-2.5 text-body-md font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Stays a Server Component: `<Show>` handles the signed-in/signed-out split on
 * the client without turning the whole header into one.
 */
export function HeaderAuth({ className }: { className?: string }) {
  return (
    // No reserved width: `Show` resolves server-side, so the right control is
    // already in the SSR markup and a fixed slot would only pad the avatar.
    <div className={cn("flex items-center", className)}>
      <Show
        when="signed-in"
        fallback={
          <Link href="/sign-in" className={LOGIN_LINK_CLASSES}>
            Login
          </Link>
        }
      >
        <UserButton showName appearance={headerUserButtonAppearance} />
      </Show>
    </div>
  );
}
