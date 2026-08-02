import { timingSafeEqual } from "node:crypto";

import {
  DEFAULT_LIMIT_PER_SOURCE,
  MAX_LIMIT_PER_SOURCE,
  runManualScrape,
} from "@/lib/pipeline/scrape";
import { getActiveSources } from "@/lib/supabase/queries/sources";
import type { Source } from "@/lib/supabase/types";

/**
 * `POST /api/scrape` — the manual scrape trigger (AGENTS.md §14/§16).
 *
 * Thin by design (§5): authorize, parse the body, delegate to the pipeline,
 * respond. No parsing and no SQL live here.
 *
 * Synchronous — the run summary comes back in this response, so §16's "do not
 * rely on a run-id polling test format" is satisfied without a status route.
 */

// cheerio and Buffer need Node, not the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A full five-source run takes minutes. Note that Vercel's Hobby plan caps
// function duration well below this; local `next dev` has no cap.
export const maxDuration = 300;

interface ScrapeRequestBody {
  sources?: string[];
  limitPerSource?: number;
}

/**
 * §15: the shared admin secret, as the `x-SKEW-admin-secret` header.
 *
 * Compared in constant time. The length check comes first because
 * `timingSafeEqual` throws on mismatched buffer lengths — and length alone is
 * not a useful oracle for a secret of unknown length.
 */
function isAuthorized(request: Request): boolean {
  const expected = process.env.SKEW_ADMIN_SECRET;
  const provided = request.headers.get("x-SKEW-admin-secret");

  if (!expected || !provided) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);

  if (expectedBytes.length !== providedBytes.length) {
    return false;
  }

  return timingSafeEqual(expectedBytes, providedBytes);
}

/**
 * Hand-written body validation — the request shape is two optional fields, and
 * Zod arrives with the §19 AI-output validation that actually needs it.
 */
function parseBody(value: unknown): ScrapeRequestBody | { error: string } {
  if (value === null || value === undefined) {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "Body must be a JSON object." };
  }

  const body = value as Record<string, unknown>;
  const parsed: ScrapeRequestBody = {};

  if (body.sources !== undefined) {
    if (
      !Array.isArray(body.sources) ||
      body.sources.some((entry) => typeof entry !== "string" || !entry.trim())
    ) {
      return { error: "`sources` must be an array of non-empty strings." };
    }

    parsed.sources = body.sources as string[];
  }

  if (body.limitPerSource !== undefined) {
    const limit = body.limitPerSource;

    if (
      typeof limit !== "number" ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_LIMIT_PER_SOURCE
    ) {
      return {
        error: `\`limitPerSource\` must be an integer between 1 and ${MAX_LIMIT_PER_SOURCE}.`,
      };
    }

    parsed.limitPerSource = limit;
  }

  return parsed;
}

/**
 * Narrows the active sources to the requested names or ids.
 *
 * A name that matches nothing is an error, not a silent full-fleet scrape — a
 * typo should not quietly cost five sources' worth of Oxylabs requests.
 */
function selectSources(
  active: Source[],
  requested: string[] | undefined,
): Source[] | { error: string } {
  if (requested === undefined) {
    return active;
  }

  const selected: Source[] = [];
  const unknown: string[] = [];

  for (const entry of requested) {
    const needle = entry.trim().toLowerCase();
    const match = active.find(
      (source) =>
        source.name.toLowerCase() === needle || source.id.toLowerCase() === needle,
    );

    if (!match) {
      unknown.push(entry);
    } else if (!selected.some((source) => source.id === match.id)) {
      selected.push(match);
    }
  }

  if (unknown.length > 0) {
    return {
      error: `Unknown or inactive source(s): ${unknown.join(", ")}. Call GET /api/sources to see what is configured.`,
    };
  }

  return selected;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    // Rejected before any Oxylabs call or database read (§15).
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown = null;

  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : null;
  } catch {
    return Response.json({ error: "Body must be valid JSON." }, { status: 400 });
  }

  const body = parseBody(rawBody);

  if ("error" in body) {
    return Response.json({ error: body.error }, { status: 400 });
  }

  try {
    const active = await getActiveSources();
    const selected = selectSources(active, body.sources);

    if ("error" in selected) {
      return Response.json({ error: selected.error }, { status: 400 });
    }

    if (selected.length === 0) {
      return Response.json(
        {
          status: "completed",
          message:
            "No active sources are configured. Add rows to `sources` with active = true.",
          sourcesChecked: 0,
          articlesInserted: 0,
        },
        { status: 200 },
      );
    }

    const summary = await runManualScrape({
      sources: selected,
      limitPerSource: body.limitPerSource ?? DEFAULT_LIMIT_PER_SOURCE,
    });

    return Response.json(summary, { status: 200 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    console.error(`[scrape] scrape-failed — ${message}`);

    // The message names the failing step, never a credential (§21).
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}

/**
 * §14 fixes scraping to POST. A browser hit lands here, so answer plainly
 * instead of leaving Next's bare 405.
 */
export function GET(): Response {
  return Response.json(
    {
      error:
        "Use POST with the x-SKEW-admin-secret header to start a scrape (AGENTS.md §14).",
    },
    { status: 405, headers: { Allow: "POST" } },
  );
}
