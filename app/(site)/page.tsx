import { TopicRail } from "@/components/layout/topic-rail";
import { NewsCard } from "@/components/news/news-card";
import { isTopicSlug, topicLabel } from "@/lib/news/topics";
import { getHomeArticles } from "@/lib/supabase/queries/articles";

// Cards above the fold in the widest layout; their images skip lazy loading.
const PRIORITY_CARDS = 3;

// The feed changes whenever the pipeline runs, and nothing else on this page is
// dynamic, so without this Next would be free to prerender it at build time and
// serve an empty grid forever.
export const dynamic = "force-dynamic";

interface HomeProps {
  /** Search params are a promise in Next 16 and must be awaited. */
  searchParams: Promise<{ topic?: string | string[] }>;
}

const Home = async ({ searchParams }: HomeProps) => {
  const { topic } = await searchParams;

  // `?topic=a&topic=b` arrives as an array; take the first. Anything not in the
  // vocabulary — a stale link, a hand-typed slug — falls through to null and
  // renders the full feed, which is friendlier than a 404 for a filter.
  const requested = Array.isArray(topic) ? topic[0] : topic;
  const activeTopic = isTopicSlug(requested) ? requested : null;

  const articles = await getHomeArticles({ topic: activeTopic });

  return (
    <>
      {/* Full-bleed band; the reference shows it on the home page only. */}
      <TopicRail activeTopic={activeTopic} />

      <div className="container-page py-8">
        <h1 className="text-h2">
          {activeTopic ? topicLabel(activeTopic) : "Top News"}
        </h1>

        {articles.length === 0 ? (
          <p className="mt-6 text-body-md text-muted-foreground">
            {activeTopic
              ? `No analyzed articles under ${topicLabel(activeTopic)} yet.`
              : "No analyzed articles yet. Run a scrape and analysis pass to populate the feed."}
          </p>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((article, index) => (
              <NewsCard
                key={article.id}
                article={article}
                priority={index < PRIORITY_CARDS}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
};

export default Home;
