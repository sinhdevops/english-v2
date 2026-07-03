"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import type { Json } from "@/types/database";

/**
 * Placement (Level 0) is graded client-side ("chấm bằng JS thuần" per plan
 * §3A #2) against the static test content, so this action just receives the
 * already-graded {questionId, correct} pairs — no server-side answer-key
 * lookup needed for a zero-stakes, single-user placement test.
 */
const PlacementAnswerSchema = z.object({ questionId: z.string(), correct: z.boolean() });

const PlacementAnswersSchema = z.object({
  vocab: z.array(PlacementAnswerSchema),
  grammar: z.array(PlacementAnswerSchema),
  listening: z.array(PlacementAnswerSchema),
  recordingPath: z.string().optional(),
});
export type PlacementAnswersInput = z.infer<typeof PlacementAnswersSchema>;

export interface PlacementResult {
  currentLevel: number;
  currentDay: number;
  scores: { vocab: number; grammar: number; listening: number; totalPercent: number };
}

/**
 * The plan doesn't specify exact score->week thresholds (only the example
 * copy "Bạn bắt đầu ở Level 1, tuần 3"), so this is a simple, documented
 * rule-based heuristic picking a starting day within Level 1 — not a
 * precision placement algorithm.
 */
function decideStartingPoint(totalPercent: number): { currentLevel: number; currentDay: number } {
  if (totalPercent < 0.3) return { currentLevel: 1, currentDay: 1 };
  if (totalPercent < 0.6) return { currentLevel: 1, currentDay: 15 };
  return { currentLevel: 1, currentDay: 29 };
}

export async function runPlacement(
  answers: PlacementAnswersInput,
): Promise<Result<PlacementResult>> {
  return toResultAsync(async () => {
    const parsed = PlacementAnswersSchema.parse(answers);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const vocabCorrect = parsed.vocab.filter((a) => a.correct).length;
    const grammarCorrect = parsed.grammar.filter((a) => a.correct).length;
    const listeningCorrect = parsed.listening.filter((a) => a.correct).length;

    const totalCorrect = vocabCorrect + grammarCorrect + listeningCorrect;
    const totalQuestions = parsed.vocab.length + parsed.grammar.length + parsed.listening.length;
    const totalPercent = totalQuestions > 0 ? totalCorrect / totalQuestions : 0;

    const { currentLevel, currentDay } = decideStartingPoint(totalPercent);

    const placementResult = {
      vocab: vocabCorrect,
      grammar: grammarCorrect,
      listening: listeningCorrect,
      totalPercent,
      recordingPath: parsed.recordingPath ?? null,
    };

    const { error } = await supabase.from("user_profiles").upsert(
      {
        user_id: userId,
        current_level: currentLevel,
        current_day: currentDay,
        placement_result: placementResult as unknown as Json,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new AppError("DB_ERROR", error.message);

    return {
      currentLevel,
      currentDay,
      scores: {
        vocab: vocabCorrect,
        grammar: grammarCorrect,
        listening: listeningCorrect,
        totalPercent,
      },
    };
  });
}
