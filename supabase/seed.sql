-- SKEW — seed data.
--
-- Run after `schema.sql` in Supabase Dashboard → SQL Editor. Idempotent: the
-- `on conflict` clause makes re-running a no-op.
--
-- These are the five sources AGENTS.md §11 names. Source URLs live here and in
-- the `sources` table only — §7 forbids hardcoding them inside scraping logic.
-- Every URL is a homepage entry page (§9); the scraper never crawls into
-- sublinks to find more listing pages.
--
-- `parser_strategy` is left null, meaning generic homepage extraction. The
-- scraping task sets a per-source strategy for any source where generic
-- extraction proves insufficient (§11). `logo_url` is optional and unused today.

insert into public.sources (name, listing_url, active) values
  ('Reuters',      'https://www.reuters.com/',       true),
  ('NPR',          'https://www.npr.org/',           true),
  ('Fox News',     'https://www.foxnews.com/',       true),
  ('BBC',          'https://www.bbc.com/news',       true),
  ('The Guardian', 'https://www.theguardian.com/us', true)
on conflict (listing_url) do nothing;
