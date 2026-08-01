import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Sign in · SKEW News",
};

/**
 * Optional catch-all so Clerk can render its own sub-steps (verification,
 * factor two, SSO callback) under the same path. Routing comes from the
 * NEXT_PUBLIC_CLERK_SIGN_IN_URL env var — do not hardcode `routing`/`path`.
 */
export default function SignInPage() {
  return <SignIn />;
}
