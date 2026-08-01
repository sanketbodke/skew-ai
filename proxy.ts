import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Next 16 renamed the middleware convention to `proxy` — same behaviour, new
 * filename (see node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md).
 *
 * This only hydrates the session; it does not gate anything. `createRouteMatcher`
 * is deprecated in Clerk v7, which asks for auth checks "as close to the resource
 * as possible", so `/news/[id]` protects itself in the page.
 */
export default clerkMiddleware();

/** Matcher copied verbatim from Clerk's clerkMiddleware reference — do not hand-edit. */
export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
