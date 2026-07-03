"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";

const GetMistakesFilterSchema = z.object({
  skill: z.string().optional(),
  resolved: z.boolean().optional(),
});
export type GetMistakesFilter = z.infer<typeof GetMistakesFilterSchema>;

export interface MistakeNote {
  id: string;
  skill: string;
  wrong: string;
  correct: string;
  reason: string | null;
  timesReviewed: number;
  timesCorrectStreak: number;
  resolved: boolean;
  createdAt: string;
}

export async function getMistakes(filter: GetMistakesFilter = {}): Promise<Result<MistakeNote[]>> {
  return toResultAsync(async () => {
    const parsed = GetMistakesFilterSchema.parse(filter);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    let query = supabase
      .from("mistake_notes")
      .select("id, skill, wrong, correct, reason, times_reviewed, times_correct_streak, resolved, created_at")
      .eq("user_id", userId);
    if (parsed.skill) query = query.eq("skill", parsed.skill);
    if (parsed.resolved !== undefined) query = query.eq("resolved", parsed.resolved);

    const { data, error } = await query.order("created_at", { ascending: false });
    if (error) throw new AppError("DB_ERROR", error.message);

    return (data ?? []).map(
      (row): MistakeNote => ({
        id: row.id,
        skill: row.skill,
        wrong: row.wrong,
        correct: row.correct,
        reason: row.reason,
        timesReviewed: row.times_reviewed,
        timesCorrectStreak: row.times_correct_streak,
        resolved: row.resolved,
        createdAt: row.created_at,
      }),
    );
  });
}

export interface PracticeMistakeResult {
  timesReviewed: number;
  timesCorrectStreak: number;
  resolved: boolean;
}

const RESOLVE_STREAK_THRESHOLD = 3;

/** 3 consecutive correct practice attempts resolves the mistake; any wrong attempt resets the streak. */
export async function practiceMistake(id: string, correct: boolean): Promise<Result<PracticeMistakeResult>> {
  return toResultAsync(async () => {
    const mistakeId = z.string().uuid().parse(id);
    const isCorrect = z.boolean().parse(correct);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: existing, error: fetchError } = await supabase
      .from("mistake_notes")
      .select("times_reviewed, times_correct_streak")
      .eq("id", mistakeId)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) throw new AppError("DB_ERROR", fetchError.message);
    if (!existing) throw new AppError("NOT_FOUND", `Mistake "${mistakeId}" not found`);

    const timesReviewed = existing.times_reviewed + 1;
    const timesCorrectStreak = isCorrect ? existing.times_correct_streak + 1 : 0;
    const resolved = timesCorrectStreak >= RESOLVE_STREAK_THRESHOLD;

    const { error: updateError } = await supabase
      .from("mistake_notes")
      .update({ times_reviewed: timesReviewed, times_correct_streak: timesCorrectStreak, resolved })
      .eq("id", mistakeId)
      .eq("user_id", userId);
    if (updateError) throw new AppError("DB_ERROR", updateError.message);

    return { timesReviewed, timesCorrectStreak, resolved };
  });
}
