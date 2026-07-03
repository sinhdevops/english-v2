"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { vnDateString } from "@/lib/datetime";
import { LessonSchema, type Lesson } from "@/types/content";

export interface DashboardData {
  todayLesson: { id: string; title: string; objectiveVi: string } | null;
  dueFlashcardsCount: number;
  streak: { current: number; longest: number };
  level: { id: number; name: string; orderNum: number } | null;
}

/** Rule-based daily plan: whatever lesson matches the user's (current_level, current_day). */
export async function getDashboard(): Promise<Result<DashboardData>> {
  return toResultAsync(async () => {
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("current_level, current_day")
      .eq("user_id", userId)
      .maybeSingle();
    if (profileError) throw new AppError("DB_ERROR", profileError.message);

    const currentLevel = profile?.current_level ?? 1;
    const currentDay = profile?.current_day ?? 1;
    const today = vnDateString(new Date());

    const [lessonResult, dueResult, streakResult, levelResult] = await Promise.all([
      supabase
        .from("lessons")
        .select("id, title, content")
        .eq("level_id", currentLevel)
        .eq("day_number", currentDay)
        .maybeSingle(),
      supabase
        .from("user_flashcard_reviews")
        .select("flashcard_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .lte("due_date", today),
      supabase.from("streaks").select("current, longest").eq("user_id", userId).maybeSingle(),
      supabase.from("levels").select("id, name, order_num").eq("id", currentLevel).maybeSingle(),
    ]);

    if (lessonResult.error) throw new AppError("DB_ERROR", lessonResult.error.message);
    if (dueResult.error) throw new AppError("DB_ERROR", dueResult.error.message);
    if (streakResult.error) throw new AppError("DB_ERROR", streakResult.error.message);
    if (levelResult.error) throw new AppError("DB_ERROR", levelResult.error.message);

    let todayLesson: DashboardData["todayLesson"] = null;
    if (lessonResult.data) {
      const parsed = LessonSchema.safeParse(lessonResult.data.content);
      todayLesson = {
        id: lessonResult.data.id,
        title: lessonResult.data.title,
        objectiveVi: parsed.success ? parsed.data.objectiveVi : "",
      };
    }

    const level = levelResult.data
      ? {
          id: levelResult.data.id,
          name: levelResult.data.name,
          orderNum: levelResult.data.order_num,
        }
      : null;

    return {
      todayLesson,
      dueFlashcardsCount: dueResult.count ?? 0,
      streak: {
        current: streakResult.data?.current ?? 0,
        longest: streakResult.data?.longest ?? 0,
      },
      level,
    };
  });
}

const GetLessonInputSchema = z.object({ id: z.string().min(1) });

export async function getLesson(id: string): Promise<Result<Lesson>> {
  return toResultAsync(async () => {
    const { id: lessonId } = GetLessonInputSchema.parse({ id });
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("lessons")
      .select("content")
      .eq("id", lessonId)
      .maybeSingle();
    if (error) throw new AppError("DB_ERROR", error.message);
    if (!data) throw new AppError("NOT_FOUND", `Lesson "${lessonId}" not found`);

    const parsed = LessonSchema.safeParse(data.content);
    if (!parsed.success) {
      throw new AppError(
        "INVALID_CONTENT",
        `Lesson "${lessonId}" content failed schema validation`,
      );
    }

    return parsed.data;
  });
}
