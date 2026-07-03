import { z } from "zod";

/**
 * Content contract — the single source of truth for lesson JSON files.
 * Both scripts/seed-content.ts (write path) and features/exercises/grader.ts
 * (read path) import these schemas, so a malformed content file fails loudly
 * at seed time instead of silently at runtime.
 */

const nonEmpty = z.string().min(1);

export const ExampleSchema = z.object({
  en: nonEmpty,
  vi: nonEmpty.optional(),
});
export type Example = z.infer<typeof ExampleSchema>;

export const VocabItemSchema = z.object({
  word: nonEmpty,
  ipa: nonEmpty,
  meaningVi: nonEmpty,
  meaningEnSimple: nonEmpty,
  collocations: z.array(nonEmpty).default([]),
  example: nonEmpty,
  audioFile: z.string().optional(),
});
export type VocabItem = z.infer<typeof VocabItemSchema>;

// ---------------------------------------------------------------------------
// Exercises — discriminated union on `type`. Every exercise carries a stable
// `id` (assigned when the content file is authored) so submitExercise(id, ...)
// and user_exercise_results can reference it, and re-seeding stays idempotent.
// ---------------------------------------------------------------------------

const ExerciseBaseSchema = z.object({
  id: nonEmpty,
  explainVi: nonEmpty,
});

export const McqExerciseSchema = ExerciseBaseSchema.extend({
  type: z.literal("mcq"),
  q: nonEmpty,
  options: z.array(nonEmpty).length(4),
  answerIndex: z.number().int().min(0).max(3),
});

export const FillBlankExerciseSchema = ExerciseBaseSchema.extend({
  type: z.literal("fill_blank"),
  q: nonEmpty.refine((v) => v.includes("___"), {
    message: "fill_blank question must contain a '___' blank",
  }),
  answer: nonEmpty,
  acceptAlso: z.array(nonEmpty).default([]),
});

export const ReorderExerciseSchema = ExerciseBaseSchema.extend({
  type: z.literal("reorder"),
  words: z.array(nonEmpty).min(2),
  answer: nonEmpty,
});

export const DictationExerciseSchema = ExerciseBaseSchema.extend({
  type: z.literal("dictation"),
  audioFile: nonEmpty,
  answer: nonEmpty,
});

export const TfngExerciseSchema = ExerciseBaseSchema.extend({
  type: z.literal("tfng"),
  statement: nonEmpty,
  answer: z.enum(["T", "F", "NG"]),
});

export const ExerciseSchema = z.discriminatedUnion("type", [
  McqExerciseSchema,
  FillBlankExerciseSchema,
  ReorderExerciseSchema,
  DictationExerciseSchema,
  TfngExerciseSchema,
]);
export type Exercise = z.infer<typeof ExerciseSchema>;

// ---------------------------------------------------------------------------
// Blocks — discriminated union on `type`. A Lesson is an ordered list of
// blocks; each block carries a stable `id` for UI keys and progress logging.
// ---------------------------------------------------------------------------

const BlockBaseSchema = z.object({
  id: nonEmpty,
});

export const TheoryBlockSchema = BlockBaseSchema.extend({
  type: z.literal("theory"),
  contentVi: nonEmpty,
  contentEn: z.string().optional(),
  examples: z.array(ExampleSchema).default([]),
});

export const VocabBlockSchema = BlockBaseSchema.extend({
  type: z.literal("vocab"),
  items: z.array(VocabItemSchema).min(1),
});

export const GrammarBlockSchema = BlockBaseSchema.extend({
  type: z.literal("grammar"),
  title: nonEmpty,
  formula: nonEmpty,
  explanationVi: nonEmpty,
  examples: z.array(ExampleSchema).default([]),
});

export const TimestampSchema = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  text: nonEmpty,
});

export const ListenBlockSchema = BlockBaseSchema.extend({
  type: z.literal("listen"),
  audioFile: nonEmpty,
  transcript: nonEmpty,
  timestamps: z.array(TimestampSchema).optional(),
  exercises: z.array(ExerciseSchema).min(1),
});

export const SpeakBlockSchema = BlockBaseSchema.extend({
  type: z.literal("speak"),
  promptType: z.enum(["repeat", "p1", "p2", "p3"]),
  promptText: nonEmpty,
  sampleAnswer: z.string().optional(),
  checklist: z.array(nonEmpty).default([]),
});

export const WriteBlockSchema = BlockBaseSchema.extend({
  type: z.literal("write"),
  promptText: nonEmpty,
  minWords: z.number().int().positive().optional(),
  checklist: z.array(nonEmpty).default([]),
});

export const QuizBlockSchema = BlockBaseSchema.extend({
  type: z.literal("quiz"),
  exercises: z.array(ExerciseSchema).min(1),
});

export const RealLifeTaskBlockSchema = BlockBaseSchema.extend({
  type: z.literal("realLifeTask"),
  taskVi: nonEmpty,
});

export const BlockSchema = z.discriminatedUnion("type", [
  TheoryBlockSchema,
  VocabBlockSchema,
  GrammarBlockSchema,
  ListenBlockSchema,
  SpeakBlockSchema,
  WriteBlockSchema,
  QuizBlockSchema,
  RealLifeTaskBlockSchema,
]);
export type Block = z.infer<typeof BlockSchema>;

// ---------------------------------------------------------------------------
// Lesson
// ---------------------------------------------------------------------------

export const LessonSchema = z.object({
  id: nonEmpty,
  levelId: z.number().int().positive(),
  dayNumber: z.number().int().positive(),
  title: nonEmpty,
  objectiveVi: nonEmpty,
  blocks: z.array(BlockSchema).min(1),
});
export type Lesson = z.infer<typeof LessonSchema>;

// ---------------------------------------------------------------------------
// Level (content/levels.json) — id 0 is the placement/entry level, no lessons attach to it.
// ---------------------------------------------------------------------------

export const LevelSchema = z.object({
  id: z.number().int().nonnegative(),
  name: nonEmpty,
  description: nonEmpty,
  orderNum: z.number().int().nonnegative(),
  unlockCriteria: z.record(z.string(), z.unknown()).default({}),
});
export type Level = z.infer<typeof LevelSchema>;

// ---------------------------------------------------------------------------
// Curriculum (content/curriculum/level-N.json) — the machine-readable weekly
// plan that scripts/generate-lesson.ts turns into full lessons.
// ---------------------------------------------------------------------------

export const CurriculumEntrySchema = z.object({
  day: z.number().int().positive(),
  title: nonEmpty,
  objectives: z.array(nonEmpty).min(1),
  vocabTheme: nonEmpty,
  grammarPoint: nonEmpty,
  pronunciationFocus: nonEmpty,
  skills: z.array(z.enum(["listening", "speaking", "reading", "writing"])).min(1),
});
export type CurriculumEntry = z.infer<typeof CurriculumEntrySchema>;

export const CurriculumSchema = z.object({
  level: z.number().int().positive(),
  entries: z.array(CurriculumEntrySchema).min(1),
});
export type Curriculum = z.infer<typeof CurriculumSchema>;
