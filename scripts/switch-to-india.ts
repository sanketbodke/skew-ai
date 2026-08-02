/**
 * One-off: switch SKEW from US/UK sources to Indian publishers.
 *
 *   node --conditions=react-server scripts/switch-to-india.ts
 *
 * Order matters and each step prints a count:
 *
 *   1. Back up every article with its analysis to `backups/`.
 *   2. Delete `article_analyses`, then `articles`.
 *   3. Deactivate the existing sources.
 *   4. Upsert the Indian sources as active.
 *
 * Step 1 is a gate, not a courtesy: if the backup cannot be written the script
 * exits before deleting anything. The deletion was chosen deliberately and is
 * irreversible against the database, so the only thing standing between a
 * change of mind and permanent loss is that file.
 *
 * On AGENTS.md §10 — articles are append-only *during scraping*; §10 forbids a
 * scrape resetting the table. This is a deliberate admin reset run by hand, not
 * scrape behaviour.
 *
 * Idempotent: re-running with an empty `articles` table deletes nothing and
 * re-upserts the same three sources.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Run from the project root with .env.local present.",
  );
  process.exit(1);
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

/**
 * The new source set.
 *
 * Three, not five: The Hindu and Hindustan Times expose no article links on
 * their homepages even with JavaScript rendered — only section and topic pages —
 * so they would cost a request per run and return nothing. See
 * `prompts/india-sources.md`.
 */
const INDIA_SOURCES = [
  {
    name: "Times of India",
    listing_url: "https://timesofindia.indiatimes.com/",
    parser_strategy: null,
    active: true,
  },
  {
    name: "Indian Express",
    listing_url: "https://indianexpress.com/",
    parser_strategy: null,
    active: true,
  },
  {
    name: "NDTV",
    listing_url: "https://www.ndtv.com/",
    parser_strategy: null,
    active: true,
  },
];

async function rest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });

  if (!response.ok) {
    throw new Error(
      `${init.method ?? "GET"} ${path} failed: ${response.status} ${await response.text()}`,
    );
  }

  return response;
}

async function main(): Promise<void> {
  // --- 1. Back up ---------------------------------------------------------
  const articles = await (
    await rest("articles?select=*,article_analyses(*),sources(name)")
  ).json();

  console.info(`[switch] ${articles.length} article(s) to back up`);

  mkdirSync("backups", { recursive: true });
  const backupPath = `backups/articles-${articles.length}-rows.json`;

  // Throws on failure, which aborts before any delete. That is the point.
  writeFileSync(backupPath, JSON.stringify(articles, null, 2), "utf8");
  console.info(`[switch] backup written to ${backupPath}`);

  // --- 2. Delete ----------------------------------------------------------
  // PostgREST refuses an unfiltered DELETE, so match every row on a column
  // that is never null rather than weakening the guard.
  const analysesBefore = await (
    await rest("article_analyses?select=id")
  ).json();
  await rest("article_analyses?id=not.is.null", { method: "DELETE" });
  console.info(`[switch] deleted ${analysesBefore.length} analysis row(s)`);

  await rest("articles?id=not.is.null", { method: "DELETE" });
  console.info(`[switch] deleted ${articles.length} article(s)`);

  // --- 3. Deactivate the old sources -------------------------------------
  // Deactivated rather than deleted: `active = false` is all §8 needs to stop
  // scraping them, and it reverses with one UPDATE. Deleting would cascade
  // into articles, making the deletion above implicit instead of explicit.
  await rest("sources?active=eq.true", {
    method: "PATCH",
    body: JSON.stringify({ active: false }),
  });
  console.info("[switch] deactivated existing sources");

  // --- 4. Insert the Indian sources --------------------------------------
  await rest("sources?on_conflict=listing_url", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(INDIA_SOURCES),
  });

  const sources = await (
    await rest("sources?select=name,listing_url,active&order=active.desc,name")
  ).json();

  console.info("\n[switch] sources now:");
  for (const source of sources) {
    console.info(
      `  ${source.active ? "active  " : "inactive"}  ${String(source.name).padEnd(16)}  ${source.listing_url}`,
    );
  }
}

await main();
