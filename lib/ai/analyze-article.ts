import "server-only";

import { groq } from "@ai-sdk/groq";
import { APICallError, generateText, Output } from "ai";

import {
  AnalysisOutputSchema,
  normaliseAnalysis,
  type NormalisedAnalysis,
} from "@/lib/ai/schema";

/**
 * The model call for one article (AGENTS.md §19).
 *
 * This module owns the prompt and the provider and nothing else: it never
 * touches Supabase and never decides what to analyze. `lib/pipeline/analyze.ts`
 * does both. Keeping the seam there is what lets the §18 cron route reuse the
 * pipeline without inheriting any opinion about prompting.
 *
 * `server-only` is load-bearing. `GROQ_API_KEY` is read here and nowhere else,
 * and §21 forbids model calls from browser code outright — if this file ever
 * reaches a client bundle the build fails, which is the point.
 *
 * NOTE — provider deviation from AGENTS.md §6. §6 lists the OpenAI provider;
 * this module uses Groq instead, on instruction, because the project's OpenAI
 * account returns `insufficient_quota` on every generation call and a trial of
 * xAI hit the same wall (new team, no credits). Groq's free tier needs no
 * billing setup, which is why it is here.
 *
 * This swap covers analysis only. §20 embeddings are a separate call with a
 * separate key — see `lib/ai/embed-article.ts`, which had to leave OpenAI for the
 * same reason and landed on Google, since Groq hosts no embedding models at all.
 * `OPENAI_API_KEY` is now read by nothing.
 */

/**
 * The analysis model, saved verbatim to `article_analyses.model` so a stored
 * analysis always names what produced it.
 *
 * Chosen for one hard requirement: the structured-output call below sends
 * `response_format: json_schema`, and most Groq-hosted models reject it outright
 * ("This model does not support response format `json_schema`"). Verified
 * against this key by sending a real schema request:
 *
 *   openai/gpt-oss-120b  → honours the schema
 *   openai/gpt-oss-20b   → accepts it but fails to produce valid JSON
 *   qwen/qwen3.6-27b     → rejects json_schema
 *   llama-3.3-70b-versatile → rejects json_schema
 *
 * Do NOT trust the "Object Generation" column in
 * `node_modules/@ai-sdk/groq/docs/` when swapping this constant — it covers
 * tool/JSON-mode generation and marks models that this call cannot use. Send a
 * `json_schema` request against the candidate first.
 */
export const ANALYSIS_MODEL = "openai/gpt-oss-120b";

/**
 * Article text sent to the model, in characters.
 *
 * `raw_text` is already cleaned body copy (§13), but a long feature runs to tens
 * of thousands of characters and the extra length does not change a framing
 * judgement — the tone and the sourcing are established early. Truncation is
 * logged by the caller when it bites.
 */
export const MAX_ARTICLE_CHARS = 12_000;

/** One request's ceiling. Comfortably above a full analysis, well short of runaway. */
const MAX_OUTPUT_TOKENS = 1_200;

/** Low but not zero: the summary still needs to read like prose. */
const TEMPERATURE = 0.2;

/** A single call that has not returned in this long is not going to. */
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * §19: "If output is invalid, retry once or mark the article as failed without
 * saving bad analysis." One retry, never more — a model that failed the schema
 * twice on the same article is not going to pass on the third attempt, and every
 * attempt is billed.
 */
const MAX_ATTEMPTS = 2;

/**
 * Retries *inside* one attempt, for transport blips the SDK can absorb on its
 * own (a 429, a dropped connection). Set explicitly because the default is 2,
 * which would compound with `MAX_ATTEMPTS` into six billed calls per article.
 *
 * The two layers cover different failures and neither replaces the other: this
 * one handles a call that did not complete, `MAX_ATTEMPTS` handles a call that
 * completed and returned something unusable.
 */
const MAX_TRANSPORT_RETRIES = 1;

const SYSTEM_PROMPT = `You are a neutral, non-partisan media analyst. You read one news article and report how it is written.

Your summary describes what the article reports. Do not adopt the article's framing, do not repeat its rhetoric as if it were your own, and do not add context, correction, or opinion the article does not contain.

Judge political framing from the article text ALONE — its word choice, which voices it quotes and in what order, what it emphasises, what it omits, and what it treats as assumed. You are never told which publication this is from, and you must not guess: a publication's reputation is not evidence about the article in front of you.

Framing rules:
- leftPercentage, centerPercentage and rightPercentage are 0-100 and must add up to exactly 100.
- Use the label matching the strongest percentage, unless your confidence is low or the percentages are close together — then use "mixed".
- Use "unclear" when the article carries little political framing at all, or when the evidence is too weak to judge. Straight wire reporting is usually heavily centre with low confidence, and saying so is the correct answer.
- "unclear" with low confidence is a correct, expected result. Do not manufacture a lean to look decisive.
- framingNotes must cite the specific evidence you used, not restate the label.
- loadedTerms are quoted verbatim from the article. Return an empty array when the language is plain.

Topics: pick what the article is about from the allowed list, most relevant first. One topic is a complete answer — do not pad the list to three. An article about a government's climate policy is politics and climate-environment, not both of those plus world.

Your output is an estimate, not a verdict. Prefer honest uncertainty over confident invention.`;

/** Why an article could not be analyzed. Mirrors `AnalysisFailureReason`. */
export type AnalyzeFailureReason = "invalid-output" | "model-error";

/** What the pipeline needs to build a prompt. Not a database row. */
export interface AnalyzableArticle {
  id: string;
  title: string;
  sourceName: string;
  publishedAt: string;
  rawText: string;
}

export type AnalyzeArticleResult =
  | { ok: true; analysis: NormalisedAnalysis; truncated: boolean }
  | { ok: false; reason: AnalyzeFailureReason; message: string };

/**
 * Fails fast with an actionable message rather than letting the provider throw
 * something opaque on the first call. The value itself is never interpolated
 * (§21) — only its absence is reported.
 */
function assertApiKey(): void {
  if (!process.env.GROQ_API_KEY) {
    throw new Error(
      "Missing GROQ_API_KEY. Create a free key at console.groq.com/keys (no billing setup required) and add it to .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }
}

function buildPrompt(article: AnalyzableArticle, text: string): string {
  // The article body is fenced so the model can tell content from instruction,
  // and the source name is given as attribution context only — the system
  // prompt already forbids using it as framing evidence.
  return [
    `Source: ${article.sourceName}`,
    `Title: ${article.title}`,
    `Published: ${article.publishedAt}`,
    "",
    "Article text:",
    "---",
    text,
    "---",
  ].join("\n");
}

/**
 * Analyzes one article.
 *
 * Returns a typed failure rather than throwing for anything the run should
 * survive — §19 wants one bad article counted and stepped over, not a run
 * aborted. A missing API key is the deliberate exception: that is a
 * configuration fault affecting every article, so it throws and stops the run
 * instead of burning through the queue failing identically.
 */
export async function analyzeArticle(
  article: AnalyzableArticle,
): Promise<AnalyzeArticleResult> {
  assertApiKey();

  const truncated = article.rawText.length > MAX_ARTICLE_CHARS;
  const text = truncated
    ? article.rawText.slice(0, MAX_ARTICLE_CHARS)
    : article.rawText;

  if (!text.trim()) {
    return { ok: false, reason: "invalid-output", message: "article has no text" };
  }

  const prompt = buildPrompt(article, text);
  let lastFailure: { reason: AnalyzeFailureReason; message: string } = {
    reason: "model-error",
    message: "no attempt was made",
  };

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const { output } = await generateText({
        model: groq(ANALYSIS_MODEL),
        output: Output.object({
          name: "article_analysis",
          description:
            "Neutral summary, sentiment, and AI-estimated political framing for one news article.",
          schema: AnalysisOutputSchema,
        }),
        system: SYSTEM_PROMPT,
        prompt,
        temperature: TEMPERATURE,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        maxRetries: MAX_TRANSPORT_RETRIES,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      // The SDK validates against the schema on the way out; §19 asks for the
      // check to be ours. Re-running it costs nothing and means the guarantee
      // holds even if the provider's own enforcement ever loosens.
      const parsed = AnalysisOutputSchema.safeParse(output);

      if (!parsed.success) {
        lastFailure = {
          reason: "invalid-output",
          message: parsed.error.issues
            .map((issue) => `${issue.path.join(".") || "output"}: ${issue.message}`)
            .join("; "),
        };
        continue;
      }

      const normalised = normaliseAnalysis(parsed.data);

      if (!normalised.ok) {
        lastFailure = { reason: "invalid-output", message: normalised.message };
        continue;
      }

      return { ok: true, analysis: normalised.analysis, truncated };
    } catch (cause) {
      // Covers NoObjectGeneratedError (unparseable response), the output getter
      // throwing when a step did not finish cleanly, timeouts, and transport
      // errors. None should take the run down.
      lastFailure = {
        reason: "model-error",
        message: cause instanceof Error ? cause.message : "unknown model error",
      };

      // An exhausted quota, a rejected key, or a malformed request will fail
      // exactly the same way on the next call. Retrying it just doubles the bill
      // for an answer we already have, so stop and let the caller count it.
      if (APICallError.isInstance(cause) && !cause.isRetryable) {
        break;
      }
    }
  }

  return { ok: false, ...lastFailure };
}
