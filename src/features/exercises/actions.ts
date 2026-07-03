"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { ExerciseSchema, type Exercise } from "@/types/content";
import {
  gradeExercise,
  UserAnswerSchema,
  type GradeResult,
  type UserAnswer,
} from "@/features/exercises/grader";

const WrongReasonSchema = z.enum(["dont_know_word", "know_but_missed", "trap", "lost_focus"]);
export type WrongReason = z.infer<typeof WrongReasonSchema>;

const SubmitExerciseInputSchema = z.object({
  exerciseId: z.string().min(1),
  answer: UserAnswerSchema,
  wrongReason: WrongReasonSchema.optional(),
});

export interface SubmitExerciseResult {
  grade: GradeResult;
  mistakeRecorded: boolean;
}

function describeCorrectAnswer(exercise: Exercise): string {
  switch (exercise.type) {
    case "mcq":
      return exercise.options[exercise.answerIndex] ?? "";
    case "fill_blank":
    case "reorder":
    case "dictation":
    case "tfng":
      return exercise.answer;
  }
}

function describeUserAnswer(answer: UserAnswer): string {
  switch (answer.type) {
    case "mcq":
      return `option #${answer.selectedIndex}`;
    case "fill_blank":
    case "dictation":
      return answer.text;
    case "reorder":
      return answer.words.join(" ");
    case "tfng":
      return answer.answer;
  }
}

/**
 * Grades an exercise, records the attempt, and — on a wrong answer — logs a
 * mistake note and (for fill_blank, the vocab-recall type) auto-creates a
 * flashcard so the missed word re-enters the SRS queue.
 */
export async function submitExercise(
  exerciseId: string,
  answer: UserAnswer,
  wrongReason?: WrongReason,
): Promise<Result<SubmitExerciseResult>> {
  return toResultAsync(async () => {
    const input = SubmitExerciseInputSchema.parse({ exerciseId, answer, wrongReason });
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: row, error: fetchError } = await supabase
      .from("exercises")
      .select("id, type, question, answer, skill")
      .eq("id", input.exerciseId)
      .maybeSingle();
    if (fetchError) throw new AppError("DB_ERROR", fetchError.message);
    if (!row) throw new AppError("NOT_FOUND", `Exercise "${input.exerciseId}" not found`);

    const questionFields =
      typeof row.question === "object" && row.question !== null ? row.question : {};
    const answerFields = typeof row.answer === "object" && row.answer !== null ? row.answer : {};
    const parsedExercise = ExerciseSchema.safeParse({
      id: row.id,
      type: row.type,
      ...questionFields,
      ...answerFields,
    });
    if (!parsedExercise.success) {
      throw new AppError(
        "INVALID_CONTENT",
        `Exercise "${input.exerciseId}" failed schema validation`,
      );
    }

    const grade = gradeExercise(parsedExercise.data, input.answer);

    const { error: insertError } = await supabase.from("user_exercise_results").insert({
      user_id: userId,
      exercise_id: input.exerciseId,
      is_correct: grade.isCorrect,
      user_answer: input.answer,
      wrong_reason: input.wrongReason ?? null,
    });
    if (insertError) throw new AppError("DB_ERROR", insertError.message);

    let mistakeRecorded = false;
    if (!grade.isCorrect) {
      const correctText = describeCorrectAnswer(parsedExercise.data);

      const { error: mistakeError } = await supabase.from("mistake_notes").insert({
        user_id: userId,
        skill: row.skill,
        wrong: describeUserAnswer(input.answer),
        correct: correctText,
        reason: input.wrongReason ?? null,
        source_ref: { exerciseId: input.exerciseId },
      });
      if (mistakeError) throw new AppError("DB_ERROR", mistakeError.message);
      mistakeRecorded = true;

      if (parsedExercise.data.type === "fill_blank") {
        const { error: flashcardError } = await supabase.from("flashcards").insert({
          user_id: userId,
          front: correctText,
          back: parsedExercise.data.explainVi,
          source: "mistake",
        });
        if (flashcardError) throw new AppError("DB_ERROR", flashcardError.message);
      }
    }

    return { grade, mistakeRecorded };
  });
}
