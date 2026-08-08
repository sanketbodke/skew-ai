import "server-only";

import { google } from "@ai-sdk/google";
import { APICallError, embed } from "ai";

/**
 * The embedding call for one article (AGENTS.md §20).
 *
 * The same seam as `lib/ai/analyze-article.ts`: this module owns the provider and
 * the input text and nothing else. It never touches Supabase and never decides
 * what to embed — `lib/pipeline/analyze.ts` does both.
 *
 * `server-only` is load-bearing. `GOOGLE_GENERATIVE_AI_API_KEY` is read here and
 * nowhere else, and §21 forbids model calls from browser code outright — if this
 * file ever reaches a client bundle the build fails, which is the point.
 *
 * NOTE — provider deviation from AGENTS.md §20. §20 specifies OpenAI's
 * `text-embedding-3-small`; this module uses Google instead, on instruction,
 * because the project's OpenAI account has no credits and the embeddings endpoint
 * rejects every call:
 *
 *   POST https://api.openai.com/v1/embeddings → 429
 *   {"type":"insufficient_quota","code":"credit_balance_exhausted"}
 *
 * `GROQ_API_KEY` cannot cover this the way it covered §6 analysis: Groq serves no
 * embedding models at all (`GET /openai/v1/models` returns none, and the
 * provider's own `textEmbeddingModel` is typed `never`). Google's free tier needs
 * no billing setup, which is why it is here.
 *
 * This is a provider swap, not a schema change. The column stays `vector(1536)`
 * exactly as §20 specifies — see `EMBEDDING_DIMENSIONS`.
 */

/**
 * The embedding model, chosen for one hard requirement: the vectors must be 1536
 * wide to fit `article_analyses.embedding`. Gemini embeddings are Matryoshka, so
 * 1536 is a supported output width rather than a truncation we invented — but it
 * has to be asked for, hence `outputDimensionality` below.
 *
 * Swapping this constant means checking the replacement can emit exactly
 * `EMBEDDING_DIMENSIONS` values. Anything else fails the length check in
 * `embedArticle` on every article rather than silently storing junk.
 */
export const EMBEDDING_MODEL = "gemini-embedding-2";

/** Fixed by the `vector(1536)` column in `supabase/schema.sql`. */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Article text sent to the embedding model, in characters.
 *
 * Gemini's embedding models cap input at roughly 2k tokens — far shorter than the
 * analysis model's window — so this is deliberately conservative: ~1.5k tokens,
 * comfortably clear of a 400. It covers the top of an article, which is where the
 * subject and framing are established.
 */
export const MAX_EMBEDDING_CHARS = 6_000;

/** One request's ceiling. An embedding call that hangs this long is not coming back. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Retries for transport blips the SDK absorbs on its own (a 429, a dropped
 * connection). Set explicitly rather than inheriting the default of 2 — the
 * pipeline already has a backfill pass that will retry a failed article on the
 * next run, so spending three calls here buys very little.
 */
const MAX_RETRIES = 1;

/** Why an article could not be embedded. Mirrors `AnalysisFailureReason`. */
export type EmbedFailureReason = "embedding-failed";

/** What the pipeline needs to build an embedding input. Not a database row. */
export interface EmbeddableArticle {
  title: string;
  rawText: string;
}

export type EmbedArticleResult =
  | { ok: true; embedding: number[]; truncated: boolean }
  | { ok: false; reason: EmbedFailureReason; message: string };

/**
 * Fails fast with an actionable message rather than letting the provider throw
 * something opaque on the first call. The value itself is never interpolated
 * (§21) — only its absence is reported.
 */
function assertApiKey(): void {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new Error(
      "Missing GOOGLE_GENERATIVE_AI_API_KEY. Create a free key at aistudio.google.com/apikey (no billing setup required) and add it to .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }
}

/**
 * Builds the text that gets embedded.
 *
 * Exported and used by **both** pipeline phases on purpose. Distances are only
 * meaningful between vectors built the same way, so if a fresh analysis embedded
 * the title plus the body while a backfill embedded the body alone, the two
 * populations would not be comparable and Related Stories would quietly rank
 * nonsense. One function, one formula.
 */
export function buildEmbeddingInput(article: EmbeddableArticle): {
  text: string;
  truncated: boolean;
} {
  const combined = `${article.title.trim()}\n\n${article.rawText.trim()}`;
  const truncated = combined.length > MAX_EMBEDDING_CHARS;

  return {
    text: truncated ? combined.slice(0, MAX_EMBEDDING_CHARS) : combined,
    truncated,
  };
}

/**
 * Guards against a vector that would poison every future distance calculation.
 *
 * Returns a boolean rather than a type predicate on purpose: the SDK already
 * types the result `number[]`, and a predicate would narrow the failure branch to
 * `never`, making the vector unreportable in the error message. The runtime
 * `Array.isArray` check stays because the type is a promise, not a guarantee.
 */
function isUsableVector(values: number[]): boolean {
  return (
    Array.isArray(values) &&
    values.length === EMBEDDING_DIMENSIONS &&
    values.every((value) => typeof value === "number" && Number.isFinite(value))
  );
}

/**
 * Embeds one article.
 *
 * Returns a typed failure rather than throwing for anything the run should
 * survive — an article that cannot be embedded still keeps its analysis, and the
 * pipeline's backfill pass picks it up next run. A missing API key is the
 * deliberate exception: that is a configuration fault affecting every article, so
 * it throws and stops the run instead of burning through the queue failing
 * identically.
 */
export async function embedArticle(
  article: EmbeddableArticle,
): Promise<EmbedArticleResult> {
  assertApiKey();

  const { text, truncated } = buildEmbeddingInput(article);

  if (!text.trim()) {
    return {
      ok: false,
      reason: "embedding-failed",
      message: "article has no text to embed",
    };
  }

  try {
    const { embedding } = await embed({
      model: google.embedding(EMBEDDING_MODEL),
      value: text,
      providerOptions: {
        google: {
          // Without this the model returns its native 3072 and every insert
          // fails the column's dimension check.
          outputDimensionality: EMBEDDING_DIMENSIONS,
          // Related Articles compares one document against others, which is what
          // this task type is tuned for.
          taskType: "SEMANTIC_SIMILARITY",
        },
      },
      maxRetries: MAX_RETRIES,
      abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!isUsableVector(embedding)) {
      return {
        ok: false,
        reason: "embedding-failed",
        message: `expected ${EMBEDDING_DIMENSIONS} finite values, got ${Array.isArray(embedding) ? `${embedding.length}` : typeof embedding}`,
      };
    }

    return { ok: true, embedding, truncated };
  } catch (cause) {
    // Covers timeouts, transport errors, and provider rejections. None of them
    // should take a run down; the message is surfaced in the run summary.
    const message =
      cause instanceof Error ? cause.message : "unknown embedding error";

    // A rejected key or a malformed request fails identically on every article.
    // Noting it in the message beats retrying the whole queue to learn the same
    // thing 40 times.
    const fatal = APICallError.isInstance(cause) && !cause.isRetryable;

    return {
      ok: false,
      reason: "embedding-failed",
      message: fatal ? `${message} (not retryable)` : message,
    };
  }
}
