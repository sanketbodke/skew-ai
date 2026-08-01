import { TopicRail } from "@/components/layout/topic-rail";
import { NewsCard } from "@/components/news/news-card";
import { getHomeArticles } from "@/lib/supabase/queries/articles";

// Cards above the fold in the widest layout; their images skip lazy loading.
const PRIORITY_CARDS = 3;

// The feed changes whenever the pipeline runs, and nothing else on this page is
// dynamic, so without this Next would be free to prerender it at build time and
// serve an empty grid forever.
export const dynamic = "force-dynamic";

const Home = async () => {
  const articles = await getHomeArticles();

  return (
    <>
      {/* Full-bleed band; the reference shows it on the home page only. */}
      <TopicRail />

      <div className="container-page py-8">
        <h1 className="text-h2">Top News</h1>

        {articles.length === 0 ? (
          <p className="mt-6 text-body-md text-muted-foreground">
            No analyzed articles yet. Run a scrape and analysis pass to populate
            the feed.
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
