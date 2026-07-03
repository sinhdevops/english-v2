import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import "server-only";
import type { Database } from "@/types/database";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * Service-role client — bypasses RLS entirely.
 *
 * Convention (not currently lint-enforced, see README): import this ONLY
 * from scripts/ (e.g. seed-content.ts). Application code (features/**,
 * app/**) must go through lib/supabase/server.ts so RLS stays the single
 * source of truth for access control.
 */
export function createAdminClient() {
  return createSupabaseClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
