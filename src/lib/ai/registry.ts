import type { z } from "zod";
import * as prompts from "@/lib/ai/prompts";

export type AiKind =
  | "explain_vocab"
  | "fix_sentence"
  | "grade_writing_task1"
  | "grade_writing_task2"
  | "grade_speaking"
  | "generate_dialogue"
  | "generate_quiz"
  | "analyze_mistakes"
  | "suggest_next_lesson"
  | "vocab_examples"
  | "generate_flashcards"
  | "generate_dictation"
  | "generate_reading_passage"
  | "generate_cue_card"
  | "roleplay_turn"
  | "generate_lesson";

export type AiTier = "cheap" | "smart";

export interface AiInputMap {
  explain_vocab: prompts.ExplainVocabInput;
  fix_sentence: prompts.FixSentenceInput;
  grade_writing_task1: prompts.GradeWritingTask1Input;
  grade_writing_task2: prompts.GradeWritingTask2Input;
  grade_speaking: prompts.GradeSpeakingInput;
  generate_dialogue: prompts.GenerateDialogueInput;
  generate_quiz: prompts.GenerateQuizInput;
  analyze_mistakes: prompts.AnalyzeMistakesInput;
  suggest_next_lesson: prompts.SuggestNextLessonInput;
  vocab_examples: prompts.VocabExamplesInput;
  generate_flashcards: prompts.GenerateFlashcardsInput;
  generate_dictation: prompts.GenerateDictationInput;
  generate_reading_passage: prompts.GenerateReadingPassageInput;
  generate_cue_card: prompts.GenerateCueCardInput;
  roleplay_turn: prompts.RoleplayTurnInput;
  generate_lesson: prompts.GenerateLessonInput;
}

export interface AiOutputMap {
  explain_vocab: prompts.ExplainVocabOutput;
  fix_sentence: prompts.FixSentenceOutput;
  grade_writing_task1: prompts.GradeWritingTask1Output;
  grade_writing_task2: prompts.GradeWritingTask2Output;
  grade_speaking: prompts.GradeSpeakingOutput;
  generate_dialogue: prompts.GenerateDialogueOutput;
  generate_quiz: prompts.GenerateQuizOutput;
  analyze_mistakes: prompts.AnalyzeMistakesOutput;
  suggest_next_lesson: prompts.SuggestNextLessonOutput;
  vocab_examples: prompts.VocabExamplesOutput;
  generate_flashcards: prompts.GenerateFlashcardsOutput;
  generate_dictation: prompts.GenerateDictationOutput;
  generate_reading_passage: prompts.GenerateReadingPassageOutput;
  generate_cue_card: prompts.GenerateCueCardOutput;
  roleplay_turn: prompts.RoleplayTurnOutput;
  generate_lesson: prompts.GenerateLessonOutput;
}

interface RegistryEntry<K extends AiKind> {
  tier: AiTier;
  buildPrompt: (input: AiInputMap[K]) => prompts.PromptMessages;
  outputSchema: z.ZodType<AiOutputMap[K]>;
}

type Registry = { [K in AiKind]: RegistryEntry<K> };

/**
 * Model tier per plan §8/§13: cheap model for everything by default; smart
 * model reserved for full scored assessments (essay + speaking banding),
 * where quality matters most and call volume is already quota-limited.
 */
export const AI_REGISTRY: Registry = {
  explain_vocab: {
    tier: "cheap",
    buildPrompt: prompts.buildExplainVocabPrompt,
    outputSchema: prompts.ExplainVocabOutputSchema,
  },
  fix_sentence: {
    tier: "cheap",
    buildPrompt: prompts.buildFixSentencePrompt,
    outputSchema: prompts.FixSentenceOutputSchema,
  },
  grade_writing_task1: {
    tier: "smart",
    buildPrompt: prompts.buildGradeWritingTask1Prompt,
    outputSchema: prompts.GradeWritingTask1OutputSchema,
  },
  grade_writing_task2: {
    tier: "smart",
    buildPrompt: prompts.buildGradeWritingTask2Prompt,
    outputSchema: prompts.GradeWritingTask2OutputSchema,
  },
  grade_speaking: {
    tier: "smart",
    buildPrompt: prompts.buildGradeSpeakingPrompt,
    outputSchema: prompts.GradeSpeakingOutputSchema,
  },
  generate_dialogue: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateDialoguePrompt,
    outputSchema: prompts.GenerateDialogueOutputSchema,
  },
  generate_quiz: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateQuizPrompt,
    outputSchema: prompts.GenerateQuizOutputSchema,
  },
  analyze_mistakes: {
    tier: "cheap",
    buildPrompt: prompts.buildAnalyzeMistakesPrompt,
    outputSchema: prompts.AnalyzeMistakesOutputSchema,
  },
  suggest_next_lesson: {
    tier: "cheap",
    buildPrompt: prompts.buildSuggestNextLessonPrompt,
    outputSchema: prompts.SuggestNextLessonOutputSchema,
  },
  vocab_examples: {
    tier: "cheap",
    buildPrompt: prompts.buildVocabExamplesPrompt,
    outputSchema: prompts.VocabExamplesOutputSchema,
  },
  generate_flashcards: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateFlashcardsPrompt,
    outputSchema: prompts.GenerateFlashcardsOutputSchema,
  },
  generate_dictation: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateDictationPrompt,
    outputSchema: prompts.GenerateDictationOutputSchema,
  },
  generate_reading_passage: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateReadingPassagePrompt,
    outputSchema: prompts.GenerateReadingPassageOutputSchema,
  },
  generate_cue_card: {
    tier: "cheap",
    buildPrompt: prompts.buildGenerateCueCardPrompt,
    outputSchema: prompts.GenerateCueCardOutputSchema,
  },
  roleplay_turn: {
    tier: "smart",
    buildPrompt: prompts.buildRoleplayTurnPrompt,
    outputSchema: prompts.RoleplayTurnOutputSchema,
  },
  generate_lesson: {
    tier: "smart",
    buildPrompt: prompts.buildGenerateLessonPrompt,
    outputSchema: prompts.GenerateLessonOutputSchema,
  },
};
