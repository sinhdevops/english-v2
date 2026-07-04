import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import "server-only";
import type { Database } from "@/types/database";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * Server-side Supabase client for Server Actions / Route Handlers.
 *
 * Phase 1 (now): the app is single-user and gated by APP_ACCESS_PASSWORD at
 * the proxy — there is no per-request Supabase Auth session, so an anon client
 * would have `auth.uid() = null` and every RLS policy (`auth.uid() = user_id`,
 * and content's `to authenticated`) would deny the request. We therefore use
 * the service-role key here and rely on application code to scope every query
 * by `getCurrentUserId()`. RLS still protects the database from the anon key
 * that ships to the browser (which never sees the service-role key).
 *
 * This is the deliberate exception to the "service role only in scripts/"
 * convention: it lives in this single server-only factory, not spread across
 * features. TODO(Phase 2 — Supabase Auth): swap this back to an anon
 * `createServerClient` bound to the request cookies once real sign-in exists,
 * making RLS the sole access-control layer again.
 *
 * `async` is kept so existing `await createClient()` call sites are unchanged.
 */
export async function createClient() {
  return createSupabaseClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

/**
 * Resolves the current user id for all server-action queries.
 *
 * Phase 1 (now): every request is attributed to one fixed user id from env.
 * Because the client above bypasses RLS, this is also the *only* thing scoping
 * each query to the user — every feature action must filter/insert by it.
 *
 * TODO(Phase 2 — Supabase Auth): once real sign-in is wired up, replace the
 * body with a `supabase.auth.getUser()` lookup. No call site changes.
 */
export function getCurrentUserId(): string {
  return serverEnv.APP_FIXED_USER_ID;
}
