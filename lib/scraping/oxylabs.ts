import "server-only";

/**
 * Oxylabs Web Scraper API client — the only module in SKEW that talks to
 * Oxylabs (AGENTS.md §5).
 *
 * Uses the **Realtime** endpoint because manual scraping is synchronous: the
 * caller waits for the HTML and `POST /api/scrape` returns the run summary in
 * its response (§16). Push-Pull (`data.oxylabs.io`) is for the Scheduler, which
 * is §18 work.
 *
 * `source: "universal"` is correct for news pages — the 40+ named sources in the
 * skill's `sources.md` are e-commerce and search targets. `parse: true` is
 * deliberately never sent: it only produces structured JSON for those named
 * sources, and what we want here is raw HTML for Cheerio.
 *
 * Credentials are read inside `readCredentials()` and never interpolated into
 * an error message, a log line, or a response body (§21).
 */

const OXYLABS_REALTIME_URL = "https://realtime.oxylabs.io/v1/queries";

/**
 * The skill is explicit that rendered Realtime requests need client timeouts
 * "near 180 seconds". Plain fetches get a shorter leash so a hung source cannot
 * eat three minutes of the run for nothing.
 */
export const OXYLABS_TIMEOUT_MS = 90_000;
export const OXYLABS_RENDER_TIMEOUT_MS = 180_000;

/**
 * How long to wait before the single retry of a transient failure.
 *
 * Measured against the live API, Oxylabs returns status 613 with an empty body
 * for roughly one in four requests to some homepages. That is a server-side
 * blip, not a bad URL, so one retry converts most of them into a success.
 */
const TRANSIENT_RETRY_DELAY_MS = 1_500;

/** A failed Oxylabs call. `status` is the HTTP status when there was one. */
export class OxylabsError extends Error {
  readonly status: number | null;
  /** Whether retrying the identical request could plausibly succeed. */
  readonly transient: boolean;

  constructor(
    message: string,
    status: number | null = null,
    transient = false,
  ) {
    super(message);
    this.name = "OxylabsError";
    this.status = status;
    this.transient = transient;
  }
}

export interface FetchedPage {
  html: string;
  statusCode: number;
  /** `results[0].url` when Oxylabs reports one — it reflects redirects. */
  finalUrl: string;
  /** Whether this response came from a `render: "html"` request. */
  rendered: boolean;
}

interface OxylabsCredentials {
  username: string;
  password: string;
}

/**
 * The HTTP Basic header both Oxylabs clients send.
 *
 * Exported so `lib/scraping/oxylabs-scheduler.ts` shares this exact credential
 * read rather than repeating it. Two copies would be two places to leak a
 * credential into a message and two places to fix when the env vars change.
 */
export function oxylabsAuthHeader(): string {
  const { username, password } = readCredentials();

  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

function readCredentials(): OxylabsCredentials {
  const username = process.env.OXY_WSA_USERNAME;
  const password = process.env.OXY_WSA_PASSWORD;

  // Named individually so the fix is obvious. The values are never echoed.
  if (!username) {
    throw new OxylabsError(
      "Missing OXY_WSA_USERNAME. Add it to .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }

  if (!password) {
    throw new OxylabsError(
      "Missing OXY_WSA_PASSWORD. Add it to .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }

  return { username, password };
}

/** Maps the documented Oxylabs failure codes to something actionable. */
function describeStatus(status: number): string {
  switch (status) {
    case 400:
      return "invalid request parameters";
    case 401:
      return "authentication failed — check OXY_WSA_USERNAME / OXY_WSA_PASSWORD";
    case 403:
      return "access denied for this target";
    case 429:
      return "rate limit exceeded";
    default:
      return `unexpected status ${status}`;
  }
}

interface OxylabsResult {
  content?: unknown;
  status_code?: unknown;
  url?: unknown;
}

/**
 * Fetches one page's HTML through Oxylabs.
 *
 * `options.render` adds `render: "html"`, which costs more per request — the
 * pipeline only sets it as a one-shot retry, never by default.
 */
export async function fetchHtml(
  url: string,
  options: { render?: boolean } = {},
): Promise<FetchedPage> {
  try {
    return await attemptFetch(url, options.render === true);
  } catch (cause) {
    if (!(cause instanceof OxylabsError) || !cause.transient) {
      throw cause;
    }

    // Exactly one retry. The Supabase skill's third principle applies to any
    // remote call: recover from errors, don't loop.
    await new Promise((resolve) =>
      setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS),
    );

    return attemptFetch(url, options.render === true);
  }
}

async function attemptFetch(
  url: string,
  render: boolean,
): Promise<FetchedPage> {
  const authorization = oxylabsAuthHeader();

  const payload: Record<string, string> = { source: "universal", url };
  if (render) {
    payload.render = "html";
  }

  let response: Response;

  try {
    response = await fetch(OXYLABS_REALTIME_URL, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(
        render ? OXYLABS_RENDER_TIMEOUT_MS : OXYLABS_TIMEOUT_MS,
      ),
    });
  } catch (cause) {
    // A timeout surfaces as a TimeoutError from AbortSignal.timeout(). Network
    // faults and timeouts are both worth one retry.
    const detail = cause instanceof Error ? cause.message : "unknown error";
    throw new OxylabsError(
      `Request to Oxylabs failed for ${url}: ${detail}`,
      null,
      true,
    );
  }

  if (!response.ok) {
    throw new OxylabsError(
      `Oxylabs rejected the request for ${url}: ${describeStatus(response.status)}`,
      response.status,
      response.status === 429 || response.status >= 500,
    );
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new OxylabsError(`Oxylabs returned a non-JSON body for ${url}`);
  }

  const results =
    typeof body === "object" && body !== null && "results" in body
      ? (body as { results: unknown }).results
      : null;

  if (!Array.isArray(results) || results.length === 0) {
    throw new OxylabsError(`Oxylabs returned no results for ${url}`);
  }

  const result = results[0] as OxylabsResult;
  const statusCode =
    typeof result.status_code === "number" ? result.status_code : 200;

  // The per-result status is separate from the Oxylabs HTTP status handled
  // above. A 404 means the article is gone (permanent); Oxylabs' own 6xx codes
  // — 613 in particular — mean it could not complete the job this time, and it
  // returns an empty body with them. Checked before the content test so the
  // message names the code rather than saying "empty content".
  if (statusCode >= 400) {
    throw new OxylabsError(
      `Target returned HTTP ${statusCode} for ${url}`,
      statusCode,
      statusCode === 429 || statusCode >= 500,
    );
  }

  // Without `parse`, `universal` returns the raw HTML string in `content`.
  if (typeof result.content !== "string" || result.content.trim() === "") {
    throw new OxylabsError(
      `Oxylabs returned empty content for ${url}`,
      statusCode,
      true,
    );
  }

  return {
    html: result.content,
    statusCode,
    finalUrl: typeof result.url === "string" && result.url ? result.url : url,
    rendered: render,
  };
}
