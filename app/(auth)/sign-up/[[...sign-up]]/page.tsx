import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Sign up · SKEW News",
};

/** See the sign-in page for why this is an optional catch-all. */
export default function SignUpPage() {
  return <SignUp />;
}
