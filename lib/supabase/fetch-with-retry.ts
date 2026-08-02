/**
 * A `fetch` that retries transport failures.
 *
 * `lib/supabase/server.ts` installs this as the Supabase client's `global.fetch`,
 * so every query in `lib/supabase/queries/` inherits it — including ones not
 * written yet. Retrying inside each exported query function instead would mean
 * remembering to do it every time, and the one that gets forgotten is the one
 * that takes a page down.
 *
 * The failure this exists for, observed on an IPv6-only/NAT64 connection:
 *
 *   getHomeArticles failed: TypeError: fetch failed
 *
 * That is undici reporting that the request never completed. It carries no
 * PostgREST message because PostgREST never saw it. Unguarded, a single dropped
 * request threw straight through the Server Component and replaced the whole
 * page with a stack trace.
 *
 * Pure and dependency-free on purpose: no Supabase types, no Next imports, no
 * `server-only`. It is a `fetch`, and it should stay testable as one.
 */

/** The first attempt plus two retries. */
const MAX_ATTEMPTS = 3;

/**
 * Backoff between attempts, in milliseconds.
 *
 * Deliberately short. A page render is blocking a user, so the worst case this
 * can add before giving up is ~550ms — long enough to ride out a blip, short
 * enough that a genuinely dead connection still fails quickly.
 */
const RETRY_DELAYS_MS = [150, 400];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Reads the abort signal off whatever `fetch` was called with.
 *
 * The signal can arrive either as an option or on a `Request` object, and a
 * caller that has already given up must not have their request replayed.
 */
function signalOf(
  input: RequestInfo | URL,
  init?: RequestInit,
): AbortSignal | null {
  if (init?.signal) {
    return init.signal;
  }

  return input instanceof Request ? input.signal : null;
}

/** Host and path only — the query string is never logged (AGENTS.md §21). */
function describe(input: RequestInfo | URL): string {
  const raw =
    input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : String(input);

  try {
    const url = new URL(raw);
    return `${url.host}${url.pathname}`;
  } catch {
    return "supabase request";
  }
}

/**
 * `fetch`, with transport failures retried.
 *
 * **Only a rejected `fetch` is retried.** A resolved `Response` is returned
 * untouched no matter its status: a 401, a 404, or a constraint violation is a
 * real answer from PostgREST, and repeating the request cannot change it — it
 * would only delay the error the caller is waiting for. That distinction is also
 * what makes this safe for the write path: a request that never arrived cannot
 * have inserted anything, so replaying it cannot duplicate a row.
 */
export const fetchWithRetry: typeof fetch = async (input, init) => {
  const signal = signalOf(input, init);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetch(input, init);
    } catch (cause) {
      const isLastAttempt = attempt >= MAX_ATTEMPTS;

      // A caller who aborted has already stopped waiting. Retrying would ignore
      // that, and the retry would abort immediately anyway.
      if (isLastAttempt || signal?.aborted) {
        throw cause;
      }

      const message = cause instanceof Error ? cause.message : "unknown error";
      console.warn(
        `[supabase] transport failure on ${describe(input)} (attempt ${attempt}/${MAX_ATTEMPTS}): ${message} — retrying`,
      );

      await sleep(RETRY_DELAYS_MS[attempt - 1]);
    }
  }
};
