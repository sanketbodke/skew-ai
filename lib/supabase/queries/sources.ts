import { createServiceClient } from "@/lib/supabase/server";
import type { Source } from "@/lib/supabase/types";

/**
 * Source reads. Scraping loads its targets from here (AGENTS.md §7/§8) — source
 * URLs live in the `sources` table and are never hardcoded in scraping logic.
 *
 * Server-only, like every module that touches the service-role client.
 */

/** Sources the scraper and scheduler may use. Only active rows qualify (§8). */
export async function getActiveSources(): Promise<Source[]> {
  const { data, error } = await createServiceClient()
    .from("sources")
    .select("*")
    // Own-table filter, so `.eq()` is safe here — the §21 gotcha is about
    // filtering on a joined table.
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`getActiveSources failed: ${error.message}`);
  }

  return data ?? [];
}

/** Every source, active or not — for showing the user what is configured. */
export async function getAllSources(): Promise<Source[]> {
  const { data, error } = await createServiceClient()
    .from("sources")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`getAllSources failed: ${error.message}`);
  }

  return data ?? [];
}
