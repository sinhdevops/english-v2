import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import "server-only";
import type { Database } from "@/types/database";
import { publicEnv, serverEnv } from "@/lib/env";

/** Server-side Supabase client (Server Components, Server Actions, Route Handlers). */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component with no request context to
            // write to — safe to ignore as long as middleware refreshes
            // the session (not applicable yet: no real Auth in Phase 1).
          }
        },
      },
    },
  );
}

/**
 * Resolves the current user id for all server-action queries.
 *
 * Phase 1 (now): the app has no real Supabase Auth session — it's a
 * single-user app gated by APP_ACCESS_PASSWORD via middleware — so every
 * request is attributed to one fixed user id from env.
 *
 * TODO(Phase 2 — Supabase Auth): once real sign-in is wired up, replace the
 * body of this function with:
 *   const supabase = await createClient();
 *   const { data: { user } } = await supabase.auth.getUser();
 *   if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in");
 *   return user.id;
 * No other call site needs to change — every feature action already calls
 * this function rather than reading the user id itself.
 */
export function getCurrentUserId(): string {
  return serverEnv.APP_FIXED_USER_ID;
}
