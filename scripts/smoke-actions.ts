#!/usr/bin/env tsx
/**
 * Live smoke test of every server action against the real Supabase project.
 * Calls each action once with real seeded data, records PASS/FAIL, exercises
 * each AI-backed kind exactly once, and proves the fix_sentence daily quota
 * actually blocks past its limit. Fixtures are created/cleaned via the
 * service-role (scripts) client.
 *
 * Usage: pnpm smoke:actions
 *
 * Note: this hits the real Gemini API (a handful of cheap flash calls) and
 * writes rows for the fixed user. It is safe to re-run — the quota test
 * detects the first block regardless of how much quota today already spent.
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { serverEnv } from "../src/lib/env";
import { getDashboard, getLesson } from "../src/features/lessons/actions";
import { submitExercise } from "../src/features/exercises/actions";
import {
  getDueFlashcards,
  reviewFlashcard,
  createFlashcard,
} from "../src/features/flashcards/actions";
import {
  uploadRecording,
  createSpeakingAttempt,
  gradeSpeaking,
} from "../src/features/speaking/actions";
import { gradeWriting } from "../src/features/writing/actions";
import { askTutor } from "../src/features/tutor/actions";
import { getMistakes, practiceMistake } from "../src/features/mistakes/actions";
import { getProgress, logEvent } from "../src/features/progress/actions";
import { runPlacement } from "../src/features/placement/actions";

const USER_ID = serverEnv.APP_FIXED_USER_ID;
const admin = createAdminClient();

type Row = { action: string; pass: boolean; detail: string };
const results: Row[] = [];

function short(value: unknown): string {
  const s = typeof value === "string" ? value : JSON.stringify(value);
  return s.length > 90 ? s.slice(0, 90) + "…" : s;
}

/** Runs one action, expecting a successful Result<T>. */
async function ok<T>(
  action: string,
  fn: () => Promise<{ ok: true; data: T } | { ok: false; error: { code: string; message: string } }>,
  summarize: (data: T) => string = short,
): Promise<T | null> {
  try {
    const r = await fn();
    if (r.ok) {
      results.push({ action, pass: true, detail: summarize(r.data) });
      return r.data;
    }
    results.push({ action, pass: false, detail: `ERR ${r.error.code}: ${r.error.message}` });
    return null;
  } catch (e) {
    results.push({ action, pass: false, detail: `THREW: ${e instanceof Error ? e.message : e}` });
    return null;
  }
}

async function main() {
  // ---- Fixtures ----
  const { data: fillEx } = await admin
    .from("exercises")
    .select("id")
    .eq("type", "fill_blank")
    .limit(1)
    .single();
  const { data: writing } = await admin
    .from("writing_submissions")
    .insert({
      user_id: USER_ID,
      task_type: "task1",
      prompt: "The chart below shows coffee consumption in three countries. Summarise the information.",
      content:
        "The chart illustrates coffee consumption across three countries over ten years. Overall, consumption rose in all three, with the steepest increase in the first country, which doubled its figure by the end of the period.",
      word_count: 40,
    })
    .select("id")
    .single();

  // ---- Content ----
  await ok("getDashboard", () => getDashboard(), (d) => `level=${d.level?.id} lesson=${d.todayLesson?.id ?? "none"}`);
  await ok("getLesson('l1-d1')", () => getLesson("l1-d1"), (d) => `title="${d.title}" blocks=${d.blocks.length}`);

  // ---- Exercises (wrong fill_blank → mistake + flashcard) ----
  if (fillEx) {
    await ok(
      "submitExercise (wrong fill_blank)",
      () => submitExercise(fillEx.id, { type: "fill_blank", text: "definitely-wrong" }, "know_but_missed"),
      (d) => `correct=${d.grade.isCorrect} mistakeRecorded=${d.mistakeRecorded}`,
    );
  } else {
    results.push({ action: "submitExercise", pass: false, detail: "no fill_blank exercise seeded" });
  }

  // ---- Flashcards ----
  const created = await ok("createFlashcard", () => createFlashcard({ front: "smoke", back: "test", source: "manual" }), (d) => `id=${d.id}`);
  await ok("getDueFlashcards", () => getDueFlashcards(), (d) => `${d.length} due`);
  if (created) {
    await ok("reviewFlashcard(good)", () => reviewFlashcard(created.id, "good"), (d) => `ease=${d.ease} interval=${d.intervalDays}d`);
  }

  // ---- Speaking (upload → attempt → grade[AI]) ----
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" });
  const uploaded = await ok("uploadRecording", () => uploadRecording(blob), (d) => d.path);
  const attempt = await ok(
    "createSpeakingAttempt",
    () => createSpeakingAttempt({ promptText: "Describe your hometown." }),
    (d) => `attemptId=${d.attemptId}`,
  );
  if (attempt) {
    await ok(
      "gradeSpeaking [AI grade_speaking]",
      () => gradeSpeaking(attempt.attemptId, "My hometown is a small quiet town near the sea. I like it because the people are friendly.", 1),
      (d) => `band=${JSON.stringify(d).slice(0, 60)}`,
    );
  }

  // ---- Writing (AI grade_writing_task1) ----
  if (writing) {
    await ok("gradeWriting [AI grade_writing_task1]", () => gradeWriting(writing.id), (d) => short(d));
  }

  // ---- Tutor: explain / example / test (3 distinct AI kinds), each once ----
  await ok("askTutor explain [AI explain_vocab]", () => askTutor({ context: "lesson", question: "commute", mode: "explain", level: "A2" }), (d) => short(d));
  await ok("askTutor example [AI vocab_examples]", () => askTutor({ context: "lesson", question: "commute", mode: "example", level: "A2" }), (d) => short(d));
  await ok("askTutor test [AI generate_quiz]", () => askTutor({ context: "Daily routines and the present simple tense.", question: "quiz me", mode: "test", level: "A2" }), (d) => short(d));

  // ---- Mistakes ----
  const mistakes = await ok("getMistakes", () => getMistakes({}), (d) => `${d.length} mistakes`);
  const firstMistake = mistakes && mistakes[0];
  if (firstMistake) {
    await ok("practiceMistake(correct)", () => practiceMistake(firstMistake.id, true), (d) => `streak=${d.timesCorrectStreak} resolved=${d.resolved}`);
  }

  // ---- Progress ----
  await ok("logEvent", () => logEvent("smoke_test", 1, { via: "smoke-actions" }), (d) => `streak=${d.streak.current}`);
  await ok("getProgress(7d)", () => getProgress("7d"), (d) => `${d.length} events`);

  // ---- Placement ----
  await ok(
    "runPlacement",
    () => runPlacement({ vocab: [{ questionId: "v1", correct: true }], grammar: [{ questionId: "g1", correct: false }], listening: [{ questionId: "l1", correct: true }] }),
    (d) => `→ level ${d.currentLevel} day ${d.currentDay}`,
  );

  // ---- Quota: fix_sentence (limit 10/day). Seed 10 log rows for today so the
  // app-level daily quota is reached deterministically, then one real "fix"
  // call must be blocked with QUOTA_EXCEEDED *before* any network request
  // (quota is checked on cache-miss, ahead of calling Gemini). This avoids
  // hammering the free-tier per-minute rate limit just to prove the counter. --
  const quotaMarker = `quota-seed-${Date.now()}`;
  const seedRows = Array.from({ length: 10 }, (_, i) => ({
    user_id: USER_ID,
    kind: "fix_sentence",
    input_hash: `${quotaMarker}-${i}`,
    input: "{}",
    output: { seeded: true },
    tokens: 0,
  }));
  const { error: seedErr } = await admin.from("ai_feedback_logs").insert(seedRows);
  if (seedErr) {
    results.push({ action: "quota fix_sentence (limit 10)", pass: false, detail: `seed failed: ${seedErr.message}` });
  } else {
    const r = await askTutor({ context: "lesson", question: `He go to school every day. Unique ${Date.now()}.`, mode: "fix", level: "A2" });
    const pass = !r.ok && r.error.code === "QUOTA_EXCEEDED";
    results.push({
      action: "quota fix_sentence (limit 10)",
      pass,
      detail: r.ok ? "NOT blocked (unexpected)" : `blocked: ${r.error.code} — ${r.error.message}`,
    });
    await admin.from("ai_feedback_logs").delete().like("input_hash", `${quotaMarker}-%`);
  }

  // ---- Report ----
  console.log("\n================ SMOKE TEST RESULTS ================");
  for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.action.padEnd(38)} ${r.detail}`);
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);

  // ---- Cleanup: remove this run's artifacts so the fixed user's data stays
  // clean and the app opens on day 1 (runPlacement above moved it forward). --
  if (writing) await admin.from("writing_submissions").delete().eq("id", writing.id);
  if (created) await admin.from("flashcards").delete().eq("id", created.id); // cascades its review
  if (attempt) await admin.from("speaking_attempts").delete().eq("id", attempt.attemptId);
  if (uploaded) await admin.storage.from("recordings").remove([uploaded.path]);
  await admin.from("progress_logs").delete().eq("user_id", USER_ID).eq("event", "smoke_test");
  if (fillEx) {
    await admin.from("user_exercise_results").delete().eq("user_id", USER_ID).eq("exercise_id", fillEx.id);
  }
  await admin.from("mistake_notes").delete().eq("user_id", USER_ID).eq("wrong", "definitely-wrong");
  await admin.from("flashcards").delete().eq("user_id", USER_ID).eq("source", "mistake");
  await admin
    .from("user_profiles")
    .upsert({ user_id: USER_ID, current_level: 1, current_day: 1 }, { onConflict: "user_id" });
  console.log("Cleaned up smoke-test artifacts; profile reset to level 1 / day 1.");

  if (failed.length > 0) process.exit(1);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.stack : e);
  process.exit(1);
});
