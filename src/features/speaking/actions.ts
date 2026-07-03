"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { vnDateString } from "@/lib/datetime";
import { callAI } from "@/lib/ai";
import { createSupabaseAiCacheStore } from "@/lib/ai/store";
import type { GradeSpeakingOutput } from "@/lib/ai/prompts";
import type { Json } from "@/types/database";

export interface UploadedRecording {
  path: string;
}

export async function uploadRecording(blob: Blob): Promise<Result<UploadedRecording>> {
  return toResultAsync(async () => {
    const supabase = await createClient();
    const userId = getCurrentUserId();
    const today = vnDateString(new Date());
    const filename = `${crypto.randomUUID()}.webm`;
    const path = `${userId}/${today}/${filename}`;

    const { error } = await supabase.storage
      .from("recordings")
      .upload(path, blob, { contentType: blob.type || "audio/webm", upsert: false });
    if (error) throw new AppError("STORAGE_ERROR", error.message);

    return { path };
  });
}

const CreateSpeakingAttemptInputSchema = z.object({
  promptId: z.string().optional(),
  promptText: z.string().min(1),
  audioPath: z.string().optional(),
});
export type CreateSpeakingAttemptInput = z.infer<typeof CreateSpeakingAttemptInputSchema>;

/** Creates the speaking_attempts row that gradeSpeaking(attemptId, transcript) later fills in with AI feedback. */
export async function createSpeakingAttempt(
  input: CreateSpeakingAttemptInput,
): Promise<Result<{ attemptId: string }>> {
  return toResultAsync(async () => {
    const parsed = CreateSpeakingAttemptInputSchema.parse(input);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data, error } = await supabase
      .from("speaking_attempts")
      .insert({
        user_id: userId,
        prompt_id: parsed.promptId ?? null,
        prompt_text: parsed.promptText,
        audio_url: parsed.audioPath ?? null,
      })
      .select("id")
      .single();
    if (error) throw new AppError("DB_ERROR", error.message);

    return { attemptId: data.id };
  });
}

const SpeakingPartSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/** Grades a speaking attempt's transcript (never pronunciation — see lib/ai/prompts.ts §5). */
export async function gradeSpeaking(
  attemptId: string,
  transcript: string,
  part: 1 | 2 | 3 = 1,
): Promise<Result<GradeSpeakingOutput>> {
  return toResultAsync(async () => {
    const parsedAttemptId = z.string().uuid().parse(attemptId);
    const parsedTranscript = z.string().min(1).parse(transcript);
    const parsedPart = SpeakingPartSchema.parse(part);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: attempt, error: fetchError } = await supabase
      .from("speaking_attempts")
      .select("prompt_text")
      .eq("id", parsedAttemptId)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) throw new AppError("DB_ERROR", fetchError.message);
    if (!attempt)
      throw new AppError("NOT_FOUND", `Speaking attempt "${parsedAttemptId}" not found`);

    const store = createSupabaseAiCacheStore(supabase);
    const aiResult = await callAI(
      "grade_speaking",
      { part: parsedPart, question: attempt.prompt_text, transcript: parsedTranscript },
      { userId, store },
    );
    if (!aiResult.ok) throw new AppError(aiResult.error.code, aiResult.error.message);

    const { error: updateError } = await supabase
      .from("speaking_attempts")
      .update({ transcript: parsedTranscript, ai_feedback: aiResult.data as unknown as Json })
      .eq("id", parsedAttemptId)
      .eq("user_id", userId);
    if (updateError) throw new AppError("DB_ERROR", updateError.message);

    return aiResult.data;
  });
}
