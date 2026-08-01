import type { HomeArticle } from "@/lib/news/types";

/**
 * Placeholder fixtures standing in for the Supabase read until the scrape and
 * analysis pipelines exist. Copy and framing splits are transcribed from the
 * home-page design reference (`public/ui-design/02-homepage.png`); the
 * percentages there do not always total 100, so they are corrected here — the
 * pipeline enforces the same rule (AGENTS.md §19).
 *
 * Images come from picsum.photos so the grid is populated without shipping
 * binaries; `next.config.ts` allow-lists that host.
 */

const image = (seed: string) => `https://picsum.photos/seed/${seed}/800/450`;

export const MOCK_HOME_ARTICLES: HomeArticle[] = [
  {
    id: "trump-iran-peace-proposal",
    title:
      "Trump Sends Iran Revised Peace Proposal With Tougher Terms: Report",
    url: "https://www.reuters.com/world/middle-east/",
    imageUrl: image("skew-iran"),
    publishedAt: "2026-06-01T14:20:00Z",
    source: { id: "reuters", name: "Reuters" },
    analysis: {
      sentimentScore: -0.32,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 20,
      centerPercentage: 31,
      rightPercentage: 49,
      confidence: 0.78,
    },
  },
  {
    id: "grapes-superfood-review",
    title:
      "Researchers Make Case for Grapes as a ‘Superfood’ After Review of Health Evidence",
    url: "https://www.npr.org/sections/health/",
    imageUrl: image("skew-grapes"),
    publishedAt: "2026-06-01T13:05:00Z",
    source: { id: "npr", name: "NPR" },
    analysis: {
      sentimentScore: 0.41,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 18,
      centerPercentage: 42,
      rightPercentage: 40,
      confidence: 0.62,
    },
  },
  {
    id: "cern-beyond-standard-model",
    title: "CERN Finds High-Significance Hint of Physics Beyond Standard Model",
    url: "https://www.bbc.com/news/science-environment",
    imageUrl: image("skew-cern"),
    publishedAt: "2026-06-01T11:45:00Z",
    source: { id: "bbc-news", name: "BBC News" },
    analysis: {
      sentimentScore: 0.28,
      sentimentLabel: "positive",
      biasLabel: "center",
      leftPercentage: 18,
      centerPercentage: 60,
      rightPercentage: 22,
      confidence: 0.85,
    },
  },
  {
    id: "brooklyn-rivera-nicaragua",
    title:
      "Indigenous Leader Brooklyn Rivera Dies in Nicaragua After Nearly 3 Years of Detention",
    url: "https://apnews.com/hub/nicaragua",
    imageUrl: image("skew-nicaragua"),
    publishedAt: "2026-06-01T10:30:00Z",
    source: { id: "associated-press", name: "Associated Press" },
    analysis: {
      sentimentScore: -0.68,
      sentimentLabel: "negative",
      biasLabel: "left",
      leftPercentage: 54,
      centerPercentage: 28,
      rightPercentage: 18,
      confidence: 0.71,
    },
  },
  {
    id: "un-security-council-lebanon",
    title:
      "UN Security Council to Hold Emergency Meeting as Israel Pushes Deeper into Lebanon",
    url: "https://www.aljazeera.com/news/",
    imageUrl: image("skew-lebanon"),
    publishedAt: "2026-06-01T09:15:00Z",
    source: { id: "al-jazeera", name: "Al Jazeera" },
    analysis: {
      sentimentScore: -0.55,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 22,
      centerPercentage: 35,
      rightPercentage: 43,
      confidence: 0.66,
    },
  },
  {
    id: "oil-prices-opec-output",
    title: "Oil Prices Dip as OPEC+ Considers Output Increase Amid Weak Demand",
    url: "https://www.bloomberg.com/energy",
    imageUrl: image("skew-oil"),
    publishedAt: "2026-06-01T08:40:00Z",
    source: { id: "bloomberg", name: "Bloomberg" },
    analysis: {
      sentimentScore: -0.12,
      sentimentLabel: "neutral",
      biasLabel: "center",
      leftPercentage: 25,
      centerPercentage: 50,
      rightPercentage: 25,
      confidence: 0.8,
    },
  },
  {
    id: "spacex-starship-test-flight",
    title: "SpaceX Launches Starship Test Flight in Milestone for Mars Program",
    url: "https://www.reuters.com/technology/space/",
    imageUrl: image("skew-starship"),
    publishedAt: "2026-06-01T07:55:00Z",
    source: { id: "reuters", name: "Reuters" },
    analysis: {
      sentimentScore: 0.52,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 12,
      centerPercentage: 45,
      rightPercentage: 43,
      confidence: 0.59,
    },
  },
  {
    id: "apple-ai-features",
    title: "Apple Unveils AI-Powered Features Across iPhone, iPad and Mac",
    url: "https://www.theguardian.com/technology",
    imageUrl: image("skew-apple"),
    publishedAt: "2026-06-01T06:30:00Z",
    source: { id: "the-guardian", name: "The Guardian" },
    analysis: {
      sentimentScore: 0.34,
      sentimentLabel: "positive",
      biasLabel: "mixed",
      leftPercentage: 15,
      centerPercentage: 40,
      rightPercentage: 45,
      confidence: 0.54,
    },
  },
  {
    id: "2025-hottest-years",
    title:
      "2025 on Track to Be Among Top 3 Hottest Years, EU Climate Service Says",
    url: "https://www.bbc.com/news/climate",
    imageUrl: image("skew-climate"),
    publishedAt: "2026-05-31T22:10:00Z",
    source: { id: "bbc-news", name: "BBC News" },
    analysis: {
      sentimentScore: -0.44,
      sentimentLabel: "negative",
      biasLabel: "unclear",
      leftPercentage: 33,
      centerPercentage: 34,
      rightPercentage: 33,
      confidence: 0.38,
    },
  },
  {
    id: "fed-holds-rates-steady",
    title:
      "Fed Holds Rates Steady, Signals Caution on Inflation and Growth Outlook",
    url: "https://www.cnbc.com/economy/",
    imageUrl: image("skew-fed"),
    publishedAt: "2026-05-31T20:25:00Z",
    source: { id: "cnbc", name: "CNBC" },
    analysis: {
      sentimentScore: -0.05,
      sentimentLabel: "neutral",
      biasLabel: "center",
      leftPercentage: 30,
      centerPercentage: 45,
      rightPercentage: 25,
      confidence: 0.83,
    },
  },
  {
    id: "real-madrid-champions-league",
    title: "Real Madrid Win Champions League After Comeback Victory in Final",
    url: "https://www.foxnews.com/sports",
    imageUrl: image("skew-madrid"),
    publishedAt: "2026-05-31T19:00:00Z",
    source: { id: "fox-news", name: "Fox News" },
    analysis: {
      sentimentScore: 0.74,
      sentimentLabel: "positive",
      biasLabel: "right",
      leftPercentage: 10,
      centerPercentage: 20,
      rightPercentage: 70,
      confidence: 0.49,
    },
  },
  {
    id: "western-canada-wildfires",
    title: "Wildfires Force Thousands to Evacuate Across Western Canada",
    url: "https://www.cbc.ca/news/canada",
    imageUrl: image("skew-wildfires"),
    publishedAt: "2026-05-31T17:35:00Z",
    source: { id: "cbc-news", name: "CBC News" },
    analysis: {
      sentimentScore: -0.61,
      sentimentLabel: "negative",
      biasLabel: "right",
      leftPercentage: 27,
      centerPercentage: 33,
      rightPercentage: 40,
      confidence: 0.57,
    },
  },
];
