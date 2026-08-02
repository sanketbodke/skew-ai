-- SKEW — seed data.
--
-- Run after `schema.sql` in Supabase Dashboard → SQL Editor. Idempotent: the
-- `on conflict` clause makes re-running a no-op.
--
-- SKEW covers Indian news. Source URLs live here and in the `sources` table
-- only — §7 forbids hardcoding them inside scraping logic. Every URL is a
-- homepage entry page (§9); the scraper never crawls into sublinks to find more
-- listing pages.
--
-- `parser_strategy` is left null, meaning generic homepage extraction; the
-- per-host article-URL patterns and body selectors live in
-- `lib/scraping/candidate-url.ts` (§11/§12). `logo_url` is optional and unused.
--
-- Three publishers, not five. The Hindu and Hindustan Times were probed through
-- Oxylabs with JavaScript rendering on and expose **no** article links on their
-- homepages — only section and topic pages — so they would cost a request per
-- run and return no candidates. See `prompts/india-sources.md`.
--
-- The former US/UK sources (Reuters, NPR, Fox News, BBC, The Guardian) are left
-- in the table with `active = false` rather than deleted: §8 only scrapes active
-- rows, and deleting them would cascade into any articles they own.

insert into public.sources (name, listing_url, active) values
  ('Times of India', 'https://timesofindia.indiatimes.com/', true),
  ('Indian Express', 'https://indianexpress.com/',           true),
  ('NDTV',           'https://www.ndtv.com/',                true)
on conflict (listing_url) do nothing;
