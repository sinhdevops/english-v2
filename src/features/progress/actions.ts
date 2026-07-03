"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { updateStreak } from "@/features/progress/streak";
import type { Json } from "@/types/database";

const ProgressRangeSchema = z.enum(["7d", "30d", "90d", "all"]);
export type ProgressRange = z.infer<typeof ProgressRangeSchema>;

export interface ProgressLogEntry {
  event: string;
  value: number | null;
  meta: unknown;
  createdAt: string;
}

const RANGE_DAYS: Record<Exclude<ProgressRange, "all">, number> = { "7d": 7, "30d": 30, "90d": 90 };

/** Raw progress_logs rows for the range — aggregation into charts is a UI concern. */
export async function getProgress(range: ProgressRange = "30d"): Promise<Result<ProgressLogEntry[]>> {
  return toResultAsync(async () => {
    const parsedRange = ProgressRangeSchema.parse(range);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    let query = supabase
      .from("progress_logs")
      .select("event, value, meta, created_at")
      .eq("user_id", userId);
    if (parsedRange !== "all") {
      const since = new Date();
      since.setUTCDate(since.getUTCDate() - RANGE_DAYS[parsedRange]);
      query = query.gte("created_at", since.toISOString());
    }

    const { data, error } = await query.order("created_at", { ascending: true });
    if (error) throw new AppError("DB_ERROR", error.message);

    return (data ?? []).map(
      (row): ProgressLogEntry => ({
        event: row.event,
        value: row.value,
        meta: row.meta,
        createdAt: row.created_at,
      }),
    );
  });
}

const LogEventInputSchema = z.object({
  event: z.string().min(1),
  value: z.number().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export interface LogEventResult {
  streak: { current: number; longest: number };
}

/** Any tracked event counts as "active today" for streak purposes (simplest defensible rule). */
export async function logEvent(
  event: string,
  value?: number,
  meta?: Record<string, unknown>,
): Promise<Result<LogEventResult>> {
  return toResultAsync(async () => {
    const input = LogEventInputSchema.parse({ event, value, meta });
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { error: insertError } = await supabase.from("progress_logs").insert({
      user_id: userId,
      event: input.event,
      value: input.value ?? null,
      meta: (input.meta ?? null) as Json | null,
    });
    if (insertError) throw new AppError("DB_ERROR", insertError.message);

    const { data: streakRow, error: streakFetchError } = await supabase
      .from("streaks")
      .select("current, longest, last_active_date")
      .eq("user_id", userId)
      .maybeSingle();
    if (streakFetchError) throw new AppError("DB_ERROR", streakFetchError.message);

    const nextStreak = updateStreak({
      current: streakRow?.current ?? 0,
      longest: streakRow?.longest ?? 0,
      lastActiveDate: streakRow?.last_active_date ?? null,
    });

    const { error: upsertError } = await supabase.from("streaks").upsert(
      {
        user_id: userId,
        current: nextStreak.current,
        longest: nextStreak.longest,
        last_active_date: nextStreak.lastActiveDate,
      },
      { onConflict: "user_id" },
    );
    if (upsertError) throw new AppError("DB_ERROR", upsertError.message);

    return { streak: { current: nextStreak.current, longest: nextStreak.longest } };
  });
}
