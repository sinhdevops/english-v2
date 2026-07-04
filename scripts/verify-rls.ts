#!/usr/bin/env tsx
/**
 * Proves Row Level Security is actually enforced on the live database — not
 * just declared in the migration. Creates a throwaway second auth user, signs
 * in as them through the *anon* key (the same path the browser uses), and
 * asserts they can read shared content but cannot see or write the fixed
 * user's private rows. Cleans up everything it creates.
 *
 * Usage: pnpm verify:rls   (exits non-zero if any assertion fails)
 *
 * RLS model under test (supabase/migrations/0001_init.sql):
 *   - content tables (levels, ...) : SELECT to `authenticated` using (true)
 *   - user tables (flashcards, ...): ALL using (auth.uid() = user_id)
 */
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { publicEnv, serverEnv } from "../src/lib/env";
import { createAdminClient } from "../src/lib/supabase/admin";

const FIXED_USER_ID = serverEnv.APP_FIXED_USER_ID;
const TEMP_EMAIL = `rls-probe-${Date.now()}@example.com`;
const TEMP_PASSWORD = `Rls!${Math.random().toString(36).slice(2)}Aa1`;

type Check = { name: string; pass: boolean; detail: string };
const checks: Check[] = [];
function record(name: string, pass: boolean, detail: string): void {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}

function anonClient() {
  return createSupabaseClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

async function main() {
  const admin = createAdminClient();

  // --- Fixtures (via service role, bypasses RLS) ---
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: TEMP_EMAIL,
    password: TEMP_PASSWORD,
    email_confirm: true,
  });
  if (createErr || !created.user) throw new Error(`createUser failed: ${createErr?.message}`);
  const tempUserId = created.user.id;

  const { data: fixture, error: fixtureErr } = await admin
    .from("flashcards")
    .insert({ user_id: FIXED_USER_ID, front: "rls-fixture", back: "x", source: "manual" })
    .select("id")
    .single();
  if (fixtureErr || !fixture) throw new Error(`fixture insert failed: ${fixtureErr?.message}`);
  const fixtureId = fixture.id;

  try {
    // === Authenticated as the SECOND user (through the anon key) ===
    const user2 = anonClient();
    const { error: signInErr } = await user2.auth.signInWithPassword({
      email: TEMP_EMAIL,
      password: TEMP_PASSWORD,
    });
    if (signInErr) throw new Error(`temp user sign-in failed: ${signInErr.message}`);

    // 1. Can read shared content.
    const content = await user2.from("levels").select("id").limit(1);
    record(
      "user2 CAN read content (levels)",
      !content.error && (content.data?.length ?? 0) > 0,
      content.error ? content.error.message : `rows=${content.data?.length}`,
    );

    // 2. Cannot SELECT the fixed user's private rows (RLS filters them out).
    const seeFixed = await user2.from("flashcards").select("id").eq("user_id", FIXED_USER_ID);
    record(
      "user2 CANNOT read fixed user's flashcards",
      !seeFixed.error && (seeFixed.data?.length ?? 0) === 0,
      seeFixed.error ? seeFixed.error.message : `rows=${seeFixed.data?.length} (expected 0)`,
    );

    // 3. Cannot SELECT the fixed user's exercise results either.
    const seeResults = await user2
      .from("user_exercise_results")
      .select("id")
      .eq("user_id", FIXED_USER_ID);
    record(
      "user2 CANNOT read fixed user's exercise_results",
      !seeResults.error && (seeResults.data?.length ?? 0) === 0,
      seeResults.error ? seeResults.error.message : `rows=${seeResults.data?.length} (expected 0)`,
    );

    // 4. Cannot INSERT a row impersonating the fixed user (WITH CHECK blocks it).
    const forge = await user2
      .from("flashcards")
      .insert({ user_id: FIXED_USER_ID, front: "forged", back: "x", source: "manual" })
      .select("id");
    record(
      "user2 CANNOT insert as fixed user",
      !!forge.error,
      forge.error ? `blocked: ${forge.error.code}` : "INSERT unexpectedly succeeded",
    );

    // 5. Can INSERT its own row (proves the policy allows legitimate writes).
    const ownInsert = await user2
      .from("flashcards")
      .insert({ user_id: tempUserId, front: "own", back: "x", source: "manual" })
      .select("id");
    record(
      "user2 CAN insert its own flashcard",
      !ownInsert.error && (ownInsert.data?.length ?? 0) === 1,
      ownInsert.error ? ownInsert.error.message : "inserted 1",
    );

    // === Unauthenticated (raw anon, no session) ===
    const anon = anonClient();
    const anonContent = await anon.from("levels").select("id").limit(1);
    record(
      "anon (no login) CANNOT read content",
      !anonContent.error && (anonContent.data?.length ?? 0) === 0,
      anonContent.error
        ? `blocked: ${anonContent.error.code}`
        : `rows=${anonContent.data?.length} (expected 0, policy is authenticated-only)`,
    );
  } finally {
    // --- Cleanup: fixture row, then the temp user (cascades its own rows) ---
    await admin.from("flashcards").delete().eq("id", fixtureId);
    await admin.auth.admin.deleteUser(tempUserId);
    console.log(`\nCleaned up temp user ${tempUserId} and fixture ${fixtureId}.`);
  }

  const failed = checks.filter((c) => !c.pass);
  console.log(`\n${checks.length - failed.length}/${checks.length} RLS checks passed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
