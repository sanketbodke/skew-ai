import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";

import { AiSummaryCard } from "@/components/analysis/ai-summary-card";
import { BiasAnalysisCard } from "@/components/analysis/bias-analysis-card";
import { SentimentCard } from "@/components/analysis/sentiment-card";
import { NewsletterBand } from "@/components/layout/newsletter-band";
import { ArticleBody } from "@/components/news/article-body";
import { ArticleHeader } from "@/components/news/article-header";
import { ArticleHero } from "@/components/news/article-hero";
import { BiasDistribution } from "@/components/news/bias-distribution";
import { RelatedStories } from "@/components/news/related-stories";
import { splitIntoBlocks } from "@/lib/format";
import {
  getArticleDetailById,
  getArticleEmbedding,
  getRelatedArticles,
} from "@/lib/supabase/queries/articles";

interface NewsDetailsPageProps {
  /** Dynamic params are a promise in Next 16 and must be awaited. */
  params: Promise<{ id: string }>;
}

// The Clerk gate already forces this route to render per request; stating it
// keeps the guarantee if the gate ever moves.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: NewsDetailsPageProps): Promise<Metadata> {
  const { id } = await params;
  const article = await getArticleDetailById(id);

  if (!article) {
    return { title: "Article not found · SKEW News" };
  }

  return {
    title: `${article.title} · SKEW News`,
    description: splitIntoBlocks(article.analysis.summary)[0],
  };
}

const NewsDetailsPage = async ({ params }: NewsDetailsPageProps) => {
  const { id } = await params;

  // The gate runs before the article lookup so signed-out visitors cannot probe
  // which ids exist via the notFound() response.
  const { isAuthenticated, redirectToSignIn } = await auth();

  if (!isAuthenticated) {
    return redirectToSignIn({ returnBackUrl: `/news/${id}` });
  }

  // Fetched together: the embedding is keyed by the same id, so waiting for the
  // article first would cost a round trip for nothing. It is read separately
  // rather than joined onto `ArticleDetail` so 1536 floats never ride along into
  // the RSC payload of a page that does not render them.
  const [article, embedding] = await Promise.all([
    getArticleDetailById(id),
    getArticleEmbedding(id),
  ]);

  if (!article) {
    notFound();
  }

  // AGENTS.md §20: no embedding, no section. `RelatedStories` renders null for an
  // empty array, so this skips the query rather than the markup.
  const relatedArticles = embedding
    ? await getRelatedArticles(article.id, embedding)
    : [];

  return (
    <div className="container-page py-8">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <article className="flex flex-col gap-6">
          <ArticleHeader article={article} />
          <ArticleHero
            imageUrl={article.imageUrl}
            sourceName={article.source.name}
            title={article.title}
          />
          <BiasDistribution analysis={article.analysis} />
          <ArticleBody rawText={article.rawText} />
          <RelatedStories articles={relatedArticles} />
        </article>

        <aside className="flex flex-col gap-6 self-start">
          <BiasAnalysisCard analysis={article.analysis} />
          <AiSummaryCard
            analysis={article.analysis}
            analyzedAt={article.analyzedAt}
          />
          <SentimentCard analysis={article.analysis} />
        </aside>
      </div>

      <NewsletterBand className="mt-10" />
    </div>
  );
};

export default NewsDetailsPage;
