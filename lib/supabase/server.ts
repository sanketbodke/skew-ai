import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { fetchWithRetry } from "@/lib/supabase/fetch-with-retry";
import type { Database } from "@/lib/supabase/types";

/**
 * The service-role Supabase client — the only way SKEW touches the database.
 *
 * The service role bypasses RLS, and every table in this schema has RLS enabled
 * with no policies and no anon/authenticated grants (`supabase/schema.sql`), so
 * this client is not an optimisation: it is the access path. That makes the
 * `server-only` import above load-bearing. If this module ever reaches a client
 * bundle the build fails, which is the point — leaking
 * `SUPABASE_SERVICE_ROLE_KEY` to the browser would hand out full database
 * access (AGENTS.md §21).
 *
 * Import this from server modules only: Server Components, route handlers, and
 * the pipeline. Never from a `"use client"` file.
 */
let client: SupabaseClient<Database> | null = null;

export function createServiceClient(): SupabaseClient<Database> {
  if (client) {
    return client;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // Named individually so the fix is obvious; the values themselves are never
  // interpolated into the message.
  if (!url) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL. Copy it from Supabase Dashboard → Project Settings → API into .env.local (see .env.example).",
    );
  }

  if (!serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY. Copy it from Supabase Dashboard → Project Settings → API into .env.local (see .env.example). Server only — never expose it to browser code.",
    );
  }

  client = createClient<Database>(url, serviceRoleKey, {
    // There is no end-user Supabase session: auth is Clerk, and this client acts
    // as the service role. Persisting or refreshing a session would be wrong.
    auth: { persistSession: false, autoRefreshToken: false },
    // Retries dropped requests — and *only* dropped requests. HTTP errors are
    // passed through untouched, so a 401 or a constraint violation still
    // surfaces immediately instead of after three attempts. See the module for
    // why this is installed here rather than in each query.
    global: { fetch: fetchWithRetry },
  });

  return client;
}
