import { z } from "zod";

import {
  MAX_TOPICS_PER_ARTICLE,
  TOPIC_SLUGS,
  type TopicSlug,
} from "@/lib/news/topics";

/**
 * The contract for one article analysis (AGENTS.md §19).
 *
 * Two jobs, deliberately in one file and deliberately free of I/O:
 *
 *   1. `AnalysisOutputSchema` — the shape the model is forced into, and the
 *      §19 validation gate ("Validate AI output with Zod or equivalent before
 *      saving"). It is handed to the AI SDK *and* re-run explicitly against the
 *      returned object, so a provider that ever relaxed its own validation
 *      cannot slip an unchecked value past us.
 *   2. `normaliseAnalysis` — the pure step between a valid model response and a
 *      database row: reconcile the percentages, derive `bias_score`, tidy the
 *      strings.
 *
 * No `server-only` marker: there is nothing secret here, and keeping it pure
 * means the framing rules can be unit-tested without a model or a database.
 */

/** §19: what the model is asked for. `bias_score` is deliberately absent. */
export const AnalysisOutputSchema = z.object({
  summary: z
    .string()
    .min(1)
    .describe(
      "A neutral summary of what the article reports, in 3 to 6 short points. " +
        "Separate every point with a blank line. Describe the article's claims " +
        "without adopting its framing, and do not add opinion or context the " +
        "article does not contain.",
    ),
  sentimentScore: z
    .number()
    .min(-1)
    .max(1)
    .describe(
      "Overall emotional tone of the article's language, from -1 (strongly " +
        "negative) through 0 (neutral) to 1 (strongly positive). This is about " +
        "tone, not about whether the events described are good or bad.",
    ),
  sentimentLabel: z
    .enum(["positive", "neutral", "negative"])
    .describe("The label matching sentimentScore."),
  politicalFramingLabel: z
    .enum(["left", "center", "right", "mixed", "unclear"])
    .describe(
      "AI-estimated political framing. Use the label matching the strongest " +
        "percentage, unless confidence is low or the percentages are close — " +
        "then use 'mixed'. If the article carries little political framing at " +
        "all, or the evidence is too weak to judge, use 'unclear'.",
    ),
  leftPercentage: z
    .number()
    .min(0)
    .max(100)
    .describe("Share of the framing that leans left. 0-100."),
  centerPercentage: z
    .number()
    .min(0)
    .max(100)
    .describe("Share of the framing that is centrist or neutral. 0-100."),
  rightPercentage: z
    .number()
    .min(0)
    .max(100)
    .describe(
      "Share of the framing that leans right. 0-100. The three percentages " +
        "must add up to exactly 100.",
    ),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe(
      "How confident the framing estimate is, from 0 to 1. Low confidence is a " +
        "correct answer when the article gives little political signal.",
    ),
  framingNotes: z
    .string()
    .min(1)
    .describe(
      "One short paragraph naming the specific evidence in the article text " +
        "behind the framing estimate: word choice, whose voices are quoted, " +
        "what is emphasised, what is left out.",
    ),
  // Elements are not `.min(1)` on purpose. A model that pads the array with a
  // stray "" would otherwise fail the whole article and burn a retry over a
  // blank string — and `normaliseAnalysis` already trims and drops empties.
  // The schema's job is the shape; tidying belongs downstream.
  loadedTerms: z
    .array(z.string())
    .describe(
      "Emotionally or politically loaded words and phrases quoted verbatim " +
        "from the article. Empty if the language is plain throughout.",
    ),
  // A closed enum, not free text — see `lib/news/topics.ts` for why. The `.min(1)`
  // is safe in a way the loadedTerms one would not be: every article is about
  // something, and `world` is always an honest fallback.
  topics: z
    .array(z.enum(TOPIC_SLUGS))
    .min(1)
    .max(MAX_TOPICS_PER_ARTICLE)
    .describe(
      `What the article is about. Choose 1 to ${MAX_TOPICS_PER_ARTICLE} from ` +
        "the allowed list, most relevant first. Choose only what the article is " +
        "actually about — do not pad the list to three.",
    ),
});

export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;

/**
 * The disclaimer stored on every analysis (§19: framing must be shown as
 * AI-estimated, not objective truth).
 *
 * A module constant rather than a model field on purpose — this is the wording
 * that tells a reader how much to trust the numbers, and it should not vary by
 * article, by run, or by whatever the model felt like writing that call.
 */
export const ANALYSIS_DISCLAIMER =
  "These sentiment and political framing figures are AI-estimated from the " +
  "article's own text. They are an automated reading, not an objective measure " +
  "of the article or its publisher, and they can be wrong.";

/** Loaded terms kept per article — enough to be evidence, not a word cloud. */
const MAX_LOADED_TERMS = 12;

/**
 * How far the model's raw percentages may miss 100 before the response is
 * treated as invalid rather than repaired.
 *
 * A response summing to 99 or 101 is a rounding slip and is worth reconciling.
 * A response summing to 90 means the model was not doing the task, and quietly
 * stretching it to 100 would manufacture a number nobody estimated.
 */
const PERCENTAGE_SUM_TOLERANCE = 2;

/** Everything a `article_analyses` row needs, minus the article reference. */
export interface NormalisedAnalysis {
  summary: string;
  sentimentScore: number;
  sentimentLabel: AnalysisOutput["sentimentLabel"];
  biasScore: number;
  biasLabel: AnalysisOutput["politicalFramingLabel"];
  leftPercentage: number;
  centerPercentage: number;
  rightPercentage: number;
  confidence: number;
  framingNotes: string;
  loadedTerms: string[];
  topics: TopicSlug[];
}

export type NormaliseResult =
  | { ok: true; analysis: NormalisedAnalysis }
  | { ok: false; message: string };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds to `places` decimals without the float tail `toFixed` would leave. */
function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/**
 * Forces three percentages to integers totalling exactly 100.
 *
 * Largest-remainder: floor everything, then hand the leftover points to the
 * entries whose fractional part was largest. That is the apportionment rule
 * that keeps each value closest to what the model actually said, and it matters
 * because `article_analyses_percentages_sum` is a hard database CHECK — an
 * unreconciled 33/33/33 would abort the insert mid-run.
 */
function reconcileToHundred(
  values: readonly [number, number, number],
): [number, number, number] {
  const floored = values.map(Math.floor);
  const shortfall = 100 - floored.reduce((sum, value) => sum + value, 0);

  const order = values
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);

  const result: [number, number, number] = [floored[0], floored[1], floored[2]];

  // `shortfall` is at most 2 given the tolerance above, but loop defensively
  // rather than assuming — a negative shortfall takes points back the same way.
  for (let step = 0; step < Math.abs(shortfall); step += 1) {
    const target = order[step % order.length].index;
    result[target] += shortfall > 0 ? 1 : -1;
  }

  return result;
}

/**
 * Dedupes topics and enforces the cap, preserving the model's ordering (it is
 * asked for most-relevant-first).
 *
 * Exported because the backfill classifier in `lib/ai/classify-topics.ts` needs
 * the same treatment, and two copies of this rule would eventually disagree.
 * The schema already guarantees the slugs are in the vocabulary, so there is
 * nothing to reject here — only tidying.
 */
export function normaliseTopics(topics: readonly TopicSlug[]): TopicSlug[] {
  return [...new Set(topics)].slice(0, MAX_TOPICS_PER_ARTICLE);
}

/**
 * Turns a schema-valid model response into a row-ready analysis, or explains
 * why it cannot.
 *
 * The one rejection here is the percentage sum. Everything else is repair:
 * clamping, trimming, deduping. That split is intentional — a value outside its
 * range is a slip worth absorbing, but percentages that do not describe a whole
 * are a different answer to the question that was asked.
 */
export function normaliseAnalysis(output: AnalysisOutput): NormaliseResult {
  const rawSum =
    output.leftPercentage + output.centerPercentage + output.rightPercentage;

  if (Math.abs(rawSum - 100) > PERCENTAGE_SUM_TOLERANCE) {
    return {
      ok: false,
      message: `framing percentages sum to ${round(rawSum, 2)}, not 100`,
    };
  }

  const [leftPercentage, centerPercentage, rightPercentage] = reconcileToHundred(
    [output.leftPercentage, output.centerPercentage, output.rightPercentage],
  );

  const summary = output.summary.trim();
  const framingNotes = output.framingNotes.trim();

  if (!summary || !framingNotes) {
    return { ok: false, message: "summary or framing notes were blank" };
  }

  // Case-insensitive dedupe, first spelling wins.
  const seen = new Set<string>();
  const loadedTerms: string[] = [];

  for (const term of output.loadedTerms) {
    const trimmed = term.trim();
    const key = trimmed.toLowerCase();

    if (trimmed && !seen.has(key)) {
      seen.add(key);
      loadedTerms.push(trimmed);
    }

    if (loadedTerms.length === MAX_LOADED_TERMS) {
      break;
    }
  }

  return {
    ok: true,
    analysis: {
      summary,
      sentimentScore: round(clamp(output.sentimentScore, -1, 1), 3),
      sentimentLabel: output.sentimentLabel,
      // §7/§19: derived in code, never asked of the model, so it can never
      // contradict the percentages it is supposed to summarise.
      biasScore: round((rightPercentage - leftPercentage) / 100, 3),
      biasLabel: output.politicalFramingLabel,
      leftPercentage,
      centerPercentage,
      rightPercentage,
      confidence: round(clamp(output.confidence, 0, 1), 3),
      framingNotes,
      loadedTerms,
      topics: normaliseTopics(output.topics),
    },
  };
}
