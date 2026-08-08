import "server-only";

import { groq } from "@ai-sdk/groq";
import { APICallError, generateText, Output } from "ai";
import { z } from "zod";

import { ANALYSIS_MODEL, MAX_ARTICLE_CHARS } from "@/lib/ai/analyze-article";
import { normaliseTopics } from "@/lib/ai/schema";
import {
  MAX_TOPICS_PER_ARTICLE,
  TOPIC_SLUGS,
  type TopicSlug,
} from "@/lib/news/topics";

/**
 * Topic classification for the backfill pass.
 *
 * A separate, much smaller call than `analyzeArticle` — and it exists only
 * because of a sequencing problem. Every analysis written before the `topics`
 * column existed has `topics = '{}'`, and §19's pending check matches articles
 * with *no* `article_analyses` row, so it will never revisit them. The same trap
 * §20 documents for embeddings.
 *
 * The alternative was re-running the full analysis on every such row, which
 * would spend ~1200 output tokens and a fresh framing judgement to obtain three
 * slugs — and would overwrite a perfectly good stored analysis with a
 * differently-worded one for no reader-visible benefit. This asks the one
 * question that is actually missing.
 *
 * New articles do NOT come through here: `AnalysisOutputSchema` already carries
 * `topics`, so they are classified in the same call that analyzes them, with the
 * full context that call has.
 *
 * Same provider and same `server-only` reasoning as `analyze-article.ts`, and
 * the same model — it is the one on this key verified to honour `json_schema`.
 */

/**
 * Just the topics — the narrowest schema that answers the question.
 *
 * Declared here rather than derived from `AnalysisOutputSchema`: that module
 * owns the full analysis contract, and this is a different, smaller contract
 * that happens to share one field. The vocabulary itself is shared, which is the
 * part that actually has to agree.
 */
const TopicOutputSchema = z.object({
  topics: z
    .array(z.enum(TOPIC_SLUGS))
    .min(1)
    .max(MAX_TOPICS_PER_ARTICLE)
    .describe(
      `What the article is about. Choose 1 to ${MAX_TOPICS_PER_ARTICLE} from ` +
        "the allowed list, most relevant first. Do not pad the list to three.",
    ),
});

/** Enough for a topic call. The subject is established in the opening paragraphs. */
const MAX_CLASSIFY_CHARS = 4_000;

/** Three slugs and nothing else. */
const MAX_OUTPUT_TOKENS = 120;

const TEMPERATURE = 0;

const REQUEST_TIMEOUT_MS = 30_000;

/** One retry, for the same reason `analyzeArticle` allows one. */
const MAX_ATTEMPTS = 2;

const MAX_TRANSPORT_RETRIES = 1;

const SYSTEM_PROMPT = `You classify news articles by subject.

Read the article and choose the topics it is actually about, most relevant first. One topic is a complete answer. Do not pad the list to three, and do not choose a topic because it is adjacent to the subject — an article about a government's climate policy is politics and climate-environment, not both of those plus world.

Use "world" for international news that does not fit a more specific topic, not as a second label on every foreign story.`;

export interface ClassifiableArticle {
  id: string;
  title: string;
  rawText: string;
}

export type ClassifyTopicsResult =
  | { ok: true; topics: TopicSlug[] }
  | { ok: false; message: string };

function assertApiKey(): void {
  if (!process.env.GROQ_API_KEY) {
    throw new Error(
      "Missing GROQ_API_KEY. Create a free key at console.groq.com/keys (no billing setup required) and add it to .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }
}

/**
 * Classifies one article.
 *
 * Returns a typed failure rather than throwing for anything the backfill should
 * survive — one unclassifiable article is counted and stepped over. A missing
 * API key throws, because that fault affects every article and failing the whole
 * queue identically helps nobody.
 */
export async function classifyTopics(
  article: ClassifiableArticle,
): Promise<ClassifyTopicsResult> {
  assertApiKey();

  const text = article.rawText.slice(
    0,
    Math.min(MAX_CLASSIFY_CHARS, MAX_ARTICLE_CHARS),
  );

  if (!text.trim()) {
    return { ok: false, message: "article has no text" };
  }

  const prompt = [`Title: ${article.title}`, "", "Article text:", "---", text, "---"].join(
    "\n",
  );

  let lastMessage = "no attempt was made";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const { output } = await generateText({
        model: groq(ANALYSIS_MODEL),
        output: Output.object({
          name: "article_topics",
          description: "The subjects one news article covers.",
          schema: TopicOutputSchema,
        }),
        system: SYSTEM_PROMPT,
        prompt,
        temperature: TEMPERATURE,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        maxRetries: MAX_TRANSPORT_RETRIES,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const parsed = TopicOutputSchema.safeParse(output);

      if (!parsed.success) {
        lastMessage = parsed.error.issues
          .map((issue) => `${issue.path.join(".") || "output"}: ${issue.message}`)
          .join("; ");
        continue;
      }

      return { ok: true, topics: normaliseTopics(parsed.data.topics) };
    } catch (cause) {
      lastMessage = cause instanceof Error ? cause.message : "unknown model error";

      // An exhausted quota or a rejected key fails identically next time.
      if (APICallError.isInstance(cause) && !cause.isRetryable) {
        break;
      }
    }
  }

  return { ok: false, message: lastMessage };
}
