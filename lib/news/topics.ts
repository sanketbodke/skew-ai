/**
 * The topic vocabulary — the closed set the AI assigns from and the topic rail
 * filters by.
 *
 * Closed on purpose. A free-form topic field produces a long tail of
 * near-duplicates ("AI" / "Artificial Intelligence" / "artificial
 * intelligence"), a rail that reshuffles every time the pipeline runs, and chips
 * that match one article each. A fixed list means a chip either has articles or
 * honestly says it does not.
 *
 * Deliberately broad. The reference comp showed entity-level chips (World Cup,
 * IPL, Arsenal FC); those are too granular for a closed set and would sit empty
 * most days.
 *
 * No `server-only`: the rail renders these labels and the model picks from these
 * slugs, so both sides of the app need the list.
 *
 * Changing this list means changing `article_analyses_topics_vocabulary` in
 * `supabase/schema.sql` in the same commit — the database CHECK enforces exactly
 * these values, and an analysis carrying a slug it does not know will be
 * rejected at insert time, mid-run.
 */

export const TOPICS = [
  { slug: "politics", label: "Politics" },
  { slug: "business-markets", label: "Business & Markets" },
  { slug: "technology", label: "Technology" },
  { slug: "artificial-intelligence", label: "Artificial Intelligence" },
  { slug: "sports", label: "Sports" },
  { slug: "health", label: "Health" },
  { slug: "science", label: "Science" },
  { slug: "climate-environment", label: "Climate & Environment" },
  { slug: "world", label: "World" },
  { slug: "crime-justice", label: "Crime & Justice" },
  { slug: "entertainment", label: "Entertainment" },
  { slug: "education", label: "Education" },
] as const;

export type TopicSlug = (typeof TOPICS)[number]["slug"];

/**
 * The slugs alone, typed as a non-empty tuple so `z.enum` accepts it directly
 * instead of widening to `string[]`.
 */
export const TOPIC_SLUGS = TOPICS.map((topic) => topic.slug) as unknown as [
  TopicSlug,
  ...TopicSlug[],
];

/** §19-style cap. More than three topics on one article means none of them mean much. */
export const MAX_TOPICS_PER_ARTICLE = 3;

const SLUG_SET = new Set<string>(TOPIC_SLUGS);

const LABEL_BY_SLUG = new Map<string, string>(
  TOPICS.map((topic) => [topic.slug, topic.label]),
);

/**
 * Guards the `?topic=` query parameter.
 *
 * Anything unrecognised is not an error — the home page treats it as "no filter"
 * and renders the full feed, so a stale or hand-typed URL degrades to the
 * default view rather than a 500.
 */
export function isTopicSlug(value: unknown): value is TopicSlug {
  return typeof value === "string" && SLUG_SET.has(value);
}

/** The display label for a slug, or the slug itself if it is not in the list. */
export function topicLabel(slug: string): string {
  return LABEL_BY_SLUG.get(slug) ?? slug;
}
