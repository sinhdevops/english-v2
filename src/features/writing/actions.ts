"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { callAI } from "@/lib/ai";
import { createSupabaseAiCacheStore } from "@/lib/ai/store";
import type { GradeWritingTask1Output, GradeWritingTask2Output } from "@/lib/ai/prompts";
import type { Json } from "@/types/database";

/**
 * The "2 tầng" design from plan §4 is split across two actions, not bundled
 * into one call: the cheap, frequent tier is askTutor's "fix this sentence"
 * quick action (features/tutor/actions.ts, mode "fix"); this action is the
 * quota-gated full-essay assessment (task_type decides task1 vs task2).
 */
export async function gradeWriting(
  submissionId: string,
): Promise<Result<GradeWritingTask1Output | GradeWritingTask2Output>> {
  return toResultAsync(async () => {
    const parsedId = z.string().uuid().parse(submissionId);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: submission, error: fetchError } = await supabase
      .from("writing_submissions")
      .select("task_type, prompt, content")
      .eq("id", parsedId)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) throw new AppError("DB_ERROR", fetchError.message);
    if (!submission) throw new AppError("NOT_FOUND", `Writing submission "${parsedId}" not found`);

    const store = createSupabaseAiCacheStore(supabase);
    const aiInput = { prompt: submission.prompt, essay: submission.content };

    const aiResult =
      submission.task_type === "task1"
        ? await callAI("grade_writing_task1", aiInput, { userId, store })
        : await callAI("grade_writing_task2", aiInput, { userId, store });
    if (!aiResult.ok) throw new AppError(aiResult.error.code, aiResult.error.message);

    const { error: updateError } = await supabase
      .from("writing_submissions")
      .update({ ai_feedback: aiResult.data as unknown as Json })
      .eq("id", parsedId)
      .eq("user_id", userId);
    if (updateError) throw new AppError("DB_ERROR", updateError.message);

    return aiResult.data;
  });
}
