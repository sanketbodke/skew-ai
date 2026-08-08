"use client";

import Link from "next/link";
import { Show, UserButton, useUser } from "@clerk/nextjs";
import { useEffect, useRef } from "react";
import posthog from "posthog-js";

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

export function HeaderAuth({ className }: { className?: string }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const identifiedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn || !user) {
      if (identifiedUserId.current) {
        posthog.reset();
        identifiedUserId.current = null;
      }
      return;
    }

    if (identifiedUserId.current === user.id) return;

    if (identifiedUserId.current) posthog.reset();

    const personProperties = {
      ...(user.primaryEmailAddress?.emailAddress
        ? { email: user.primaryEmailAddress.emailAddress }
        : {}),
      ...(user.fullName ? { name: user.fullName } : {}),
    };

    posthog.identify(user.id, personProperties);
    identifiedUserId.current = user.id;
  }, [isLoaded, isSignedIn, user]);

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
