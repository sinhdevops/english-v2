"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { callAI } from "@/lib/ai";
import { createSupabaseAiCacheStore } from "@/lib/ai/store";
import type {
  ExplainVocabOutput,
  FixSentenceOutput,
  GenerateQuizOutput,
  VocabExamplesOutput,
} from "@/lib/ai/prompts";

/**
 * The AI-tutor screen's 4 quick actions ("Giải thích lại bằng tiếng Việt" /
 * "Cho ví dụ khác" / "Sửa câu này" / "Kiểm tra tôi") each dispatch onto one
 * of the 15 existing lib/ai kinds — no new prompt is added for this.
 *   explain -> explain_vocab (question = the word/term to re-explain)
 *   example -> vocab_examples (question = the word)
 *   fix     -> fix_sentence (question = the sentence to fix)
 *   test    -> generate_quiz (context = lesson summary to quiz on)
 */
const AskTutorModeSchema = z.enum(["explain", "example", "fix", "test"]);
export type AskTutorMode = z.infer<typeof AskTutorModeSchema>;

const AskTutorInputSchema = z.object({
  context: z.string().min(1),
  question: z.string().min(1),
  mode: AskTutorModeSchema,
  level: z.string().min(1).default("A2"),
});
export type AskTutorInput = z.infer<typeof AskTutorInputSchema>;

export type AskTutorOutput =
  ExplainVocabOutput | VocabExamplesOutput | FixSentenceOutput | GenerateQuizOutput;

export async function askTutor(input: AskTutorInput): Promise<Result<AskTutorOutput>> {
  return toResultAsync(async () => {
    const parsed = AskTutorInputSchema.parse(input);
    const supabase = await createClient();
    const userId = getCurrentUserId();
    const store = createSupabaseAiCacheStore(supabase);

    const aiResult = await (() => {
      switch (parsed.mode) {
        case "explain":
          return callAI(
            "explain_vocab",
            { word: parsed.question, level: parsed.level },
            { userId, store },
          );
        case "example":
          return callAI(
            "vocab_examples",
            { word: parsed.question, level: parsed.level },
            { userId, store },
          );
        case "fix":
          return callAI(
            "fix_sentence",
            { sentence: parsed.question, level: parsed.level },
            { userId, store },
          );
        case "test":
          return callAI("generate_quiz", { lessonSummary: parsed.context }, { userId, store });
      }
    })();

    if (!aiResult.ok) throw new AppError(aiResult.error.code, aiResult.error.message);
    return aiResult.data;
  });
}
