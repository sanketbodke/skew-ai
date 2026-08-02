import { getAllSources } from "@/lib/supabase/queries/sources";

/**
 * `GET /api/sources` — the read route behind AGENTS.md §8.
 *
 * §8 says to inspect the configured sources and show their names before running
 * a scrape; this is how. Inactive rows are included deliberately, so it is
 * obvious when a source exists but is switched off.
 *
 * No admin secret: §15 scopes that to "action routes that start or mutate
 * work". This starts nothing, mutates nothing, and exposes no credential — the
 * `listing_url`s are public homepages.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const sources = await getAllSources();

    return Response.json(
      sources.map((source) => ({
        id: source.id,
        name: source.name,
        listing_url: source.listing_url,
        parser_strategy: source.parser_strategy,
        active: source.active,
      })),
      { status: 200 },
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[sources] read-failed — ${message}`);

    return Response.json({ error: message }, { status: 500 });
  }
}
