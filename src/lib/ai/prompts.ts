import { z } from "zod";
import { LessonSchema, type CurriculumEntry, type Lesson } from "@/types/content";

/**
 * The 15 AI prompts from plan §12, each as a typed builder + Zod output
 * schema. `kind` is the cache/quota key namespace (see cache.ts, quota.ts).
 *
 * Every prompt shares one system-prompt template asking for terse, JSON-only
 * output — this keeps token usage (and cost) down.
 */

export function buildSystemPrompt(level: string): string {
  return (
    `Bạn là trợ giảng tiếng Anh cho người Việt trình độ ${level}. Trả lời NGẮN GỌN.\n` +
    "Khi được yêu cầu JSON: chỉ trả JSON hợp lệ, không markdown, không giải thích thêm."
  );
}

export interface PromptMessages {
  system: string;
  user: string;
}

// ---------------------------------------------------------------------------
// 1. Explain vocabulary
// ---------------------------------------------------------------------------

export interface ExplainVocabInput {
  word: string;
  level: string;
}

export const ExplainVocabOutputSchema = z.object({
  meaning_vi: z.string(),
  meaning_en_simple: z.string(),
  ipa: z.string(),
  collocations: z.array(z.string()).default([]),
  example: z.string(),
  example_vi: z.string(),
  note_for_vietnamese: z.string(),
});
export type ExplainVocabOutput = z.infer<typeof ExplainVocabOutputSchema>;

export function buildExplainVocabPrompt(input: ExplainVocabInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Giải thích từ "${input.word}" cho người Việt level ${input.level}. JSON:\n` +
      `{"meaning_vi":"","meaning_en_simple":"","ipa":"","collocations":["",""],` +
      `"example":"","example_vi":"","note_for_vietnamese":"lỗi người Việt hay mắc với từ này, 1 câu"}`,
  };
}

// ---------------------------------------------------------------------------
// 2. Fix a sentence
// ---------------------------------------------------------------------------

export interface FixSentenceInput {
  sentence: string;
  level: string;
}

export const FixSentenceOutputSchema = z.object({
  corrected: z.string(),
  errors: z
    .array(z.object({ wrong: z.string(), right: z.string(), reason_vi: z.string() }))
    .default([]),
  better_version: z.string().optional(),
  praise_vi: z.string().optional(),
});
export type FixSentenceOutput = z.infer<typeof FixSentenceOutputSchema>;

export function buildFixSentencePrompt(input: FixSentenceInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Sửa câu sau của học viên level ${input.level}: "${input.sentence}"\n` +
      `JSON: {"corrected":"","errors":[{"wrong":"","right":"","reason_vi":"ngắn gọn"}],"better_version":"bản tự nhiên hơn (nếu có)"}\n` +
      `Nếu câu đúng: {"corrected":"${input.sentence}","errors":[],"praise_vi":""}`,
  };
}

// ---------------------------------------------------------------------------
// 3. Grade Writing Task 1
// ---------------------------------------------------------------------------

export interface GradeWritingTask1Input {
  prompt: string;
  essay: string;
}

export const GradeWritingTask1OutputSchema = z.object({
  band_estimate: z.object({
    TA: z.number(),
    CC: z.number(),
    LR: z.number(),
    GRA: z.number(),
    overall: z.number(),
  }),
  has_overview: z.boolean(),
  top_errors: z
    .array(z.object({ quote: z.string(), fix: z.string(), reason_vi: z.string() }))
    .max(5)
    .default([]),
  missing_vi: z.string(),
  rewrite_one_sentence: z.object({ original: z.string(), improved: z.string() }),
});
export type GradeWritingTask1Output = z.infer<typeof GradeWritingTask1OutputSchema>;

export function buildGradeWritingTask1Prompt(input: GradeWritingTask1Input): PromptMessages {
  return {
    system: buildSystemPrompt("IELTS"),
    user:
      `Chấm IELTS Writing Task 1. Đề: ${input.prompt}. Bài: ${input.essay}\n` +
      `JSON: {"band_estimate":{"TA":0,"CC":0,"LR":0,"GRA":0,"overall":0},\n` +
      `"has_overview":true/false,"top_errors":[{"quote":"","fix":"","reason_vi":""}] (tối đa 5),\n` +
      `"missing_vi":"thiếu gì để lên 0.5 band, 2 câu","rewrite_one_sentence":{"original":"","improved":""}}\n` +
      `Lưu ý band chỉ là ước lượng tham khảo.`,
  };
}

// ---------------------------------------------------------------------------
// 4. Grade Writing Task 2
// ---------------------------------------------------------------------------

export interface GradeWritingTask2Input {
  prompt: string;
  essay: string;
}

export const GradeWritingTask2OutputSchema = z.object({
  band_estimate: z.object({
    TR: z.number(),
    CC: z.number(),
    LR: z.number(),
    GRA: z.number(),
    overall: z.number(),
  }),
  answered_all_parts: z.boolean(),
  thesis_clear: z.boolean(),
  top_errors: z
    .array(z.object({ quote: z.string(), fix: z.string(), reason_vi: z.string() }))
    .max(6)
    .default([]),
  weakest_criterion: z.string(),
  how_to_improve_vi: z.string(),
  upgraded_paragraph: z.object({ original: z.string(), improved: z.string() }),
});
export type GradeWritingTask2Output = z.infer<typeof GradeWritingTask2OutputSchema>;

export function buildGradeWritingTask2Prompt(input: GradeWritingTask2Input): PromptMessages {
  return {
    system: buildSystemPrompt("IELTS"),
    user:
      `Chấm IELTS Writing Task 2. Đề: ${input.prompt}. Bài: ${input.essay}\n` +
      `JSON: {"band_estimate":{"TR":0,"CC":0,"LR":0,"GRA":0,"overall":0},\n` +
      `"answered_all_parts":true/false,"thesis_clear":true/false,\n` +
      `"top_errors":[{"quote":"","fix":"","reason_vi":""}] (tối đa 6),\n` +
      `"weakest_criterion":"","how_to_improve_vi":"3 gạch đầu dòng",\n` +
      `"upgraded_paragraph":{"original":"Đoạn yếu nhất","improved":""}}`,
  };
}

// ---------------------------------------------------------------------------
// 5. Grade Speaking (transcript only, no pronunciation)
// ---------------------------------------------------------------------------

export interface GradeSpeakingInput {
  part: 1 | 2 | 3;
  question: string;
  transcript: string;
}

export const GradeSpeakingOutputSchema = z.object({
  band_estimate: z.object({ FC: z.number(), LR: z.number(), GRA: z.number() }),
  length_ok: z.boolean(),
  errors: z
    .array(z.object({ said: z.string(), better: z.string(), reason_vi: z.string() }))
    .max(4)
    .default([]),
  upgraded_answer: z.string(),
  one_tip_vi: z.string(),
});
export type GradeSpeakingOutput = z.infer<typeof GradeSpeakingOutputSchema>;

export function buildGradeSpeakingPrompt(input: GradeSpeakingInput): PromptMessages {
  return {
    system: buildSystemPrompt("IELTS"),
    user:
      `Chấm IELTS Speaking Part ${input.part} dựa trên transcript (KHÔNG chấm phát âm).\n` +
      `Câu hỏi: ${input.question}. Transcript: ${input.transcript}\n` +
      `JSON: {"band_estimate":{"FC":0,"LR":0,"GRA":0},"length_ok":true/false,\n` +
      `"errors":[{"said":"","better":"","reason_vi":""}] (tối đa 4),\n` +
      `"upgraded_answer":"bản trả lời tốt hơn giữ ý của học viên",\n` +
      `"one_tip_vi":""}`,
  };
}

// ---------------------------------------------------------------------------
// 6. Generate a real-life dialogue
// ---------------------------------------------------------------------------

export interface GenerateDialogueInput {
  situation: string;
  level: string;
}

export const GenerateDialogueOutputSchema = z.object({
  title: z.string(),
  dialogue: z.array(z.object({ speaker: z.enum(["A", "B"]), text: z.string(), vi: z.string() })),
  key_phrases: z
    .array(z.object({ en: z.string(), vi: z.string(), when_to_use_vi: z.string() }))
    .default([]),
});
export type GenerateDialogueOutput = z.infer<typeof GenerateDialogueOutputSchema>;

export function buildGenerateDialoguePrompt(input: GenerateDialogueInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Tạo hội thoại tình huống "${input.situation}" cho level ${input.level}, 8 lượt, 2 nhân vật A/B.\n` +
      `JSON: {"title":"","dialogue":[{"speaker":"A","text":"","vi":""}],\n` +
      `"key_phrases":[{"en":"","vi":"","when_to_use_vi":""}] (5 cụm)}`,
  };
}

// ---------------------------------------------------------------------------
// 7. Generate a post-lesson quiz
// ---------------------------------------------------------------------------

export interface GenerateQuizInput {
  lessonSummary: string;
}

const AiQuizMcqSchema = z.object({
  type: z.literal("mcq"),
  q: z.string(),
  options: z.array(z.string()),
  answer: z.number().int(),
  explain_vi: z.string(),
});
const AiQuizFillBlankSchema = z.object({
  type: z.literal("fill_blank"),
  q: z.string(),
  answer: z.string(),
  explain_vi: z.string(),
});
const AiQuizReorderSchema = z.object({
  type: z.literal("reorder"),
  words: z.array(z.string()),
  answer: z.string(),
  explain_vi: z.string(),
});

export const GenerateQuizOutputSchema = z.object({
  questions: z.array(
    z.discriminatedUnion("type", [AiQuizMcqSchema, AiQuizFillBlankSchema, AiQuizReorderSchema]),
  ),
});
export type GenerateQuizOutput = z.infer<typeof GenerateQuizOutputSchema>;

export function buildGenerateQuizPrompt(input: GenerateQuizInput): PromptMessages {
  return {
    system: buildSystemPrompt("phù hợp với nội dung bài"),
    user:
      `Tạo 5 câu quiz từ nội dung: ${input.lessonSummary}. Trộn loại: mcq, fill_blank, reorder.\n` +
      `JSON: {"questions":[{"type":"mcq","q":"","options":["","","",""],"answer":0,"explain_vi":""},\n` +
      `{"type":"fill_blank","q":"câu có ___","answer":"","explain_vi":""},\n` +
      `{"type":"reorder","words":[""],"answer":"","explain_vi":""}]}`,
  };
}

// ---------------------------------------------------------------------------
// 8. Analyze mistake patterns (weekly, over mistake_notes)
// ---------------------------------------------------------------------------

export interface MistakeForAnalysis {
  skill: string;
  wrong: string;
  correct: string;
  reason?: string;
}

export interface AnalyzeMistakesInput {
  mistakes: MistakeForAnalysis[];
}

export const AnalyzeMistakesOutputSchema = z.object({
  patterns: z
    .array(
      z.object({
        pattern_vi: z.string(),
        count: z.number(),
        root_cause_vi: z.string(),
        drill_vi: z.string(),
      }),
    )
    .max(3)
    .default([]),
  priority_vi: z.string(),
});
export type AnalyzeMistakesOutput = z.infer<typeof AnalyzeMistakesOutputSchema>;

export function buildAnalyzeMistakesPrompt(input: AnalyzeMistakesInput): PromptMessages {
  return {
    system: buildSystemPrompt("chung"),
    user:
      `Đây là các lỗi tuần này của học viên: ${JSON.stringify(input.mistakes)}\n` +
      `JSON: {"patterns":[{"pattern_vi":"nhóm lỗi","count":0,"root_cause_vi":"","drill_vi":"bài luyện 1 câu"}] (tối đa 3),"priority_vi":"nên sửa lỗi nào trước, 1 câu"}`,
  };
}

// ---------------------------------------------------------------------------
// 9. Suggest next lesson (Phase 5 only — rule-based is used before then)
// ---------------------------------------------------------------------------

export interface SuggestNextLessonInput {
  level: string;
  day: number;
  topMistakes: string;
  retentionRate: number;
  lessonList: Array<{ id: string; title: string }>;
}

export const SuggestNextLessonOutputSchema = z.object({
  lesson_id: z.string(),
  reason_vi: z.string(),
});
export type SuggestNextLessonOutput = z.infer<typeof SuggestNextLessonOutputSchema>;

export function buildSuggestNextLessonPrompt(input: SuggestNextLessonInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Học viên level ${input.level}, ngày ${input.day}, lỗi nổi bật: ${input.topMistakes}, retention: ${input.retentionRate}%.\n` +
      `Danh sách bài khả dụng: ${JSON.stringify(input.lessonList)}. Chọn 1 bài + lý do.\n` +
      `JSON: {"lesson_id":"","reason_vi":"1 câu"}`,
  };
}

// ---------------------------------------------------------------------------
// 10. Vocabulary -> real-life example sentences
// ---------------------------------------------------------------------------

export interface VocabExamplesInput {
  word: string;
  level: string;
}

export const VocabExamplesOutputSchema = z.object({
  sentences: z.array(z.object({ en: z.string(), vi: z.string(), situation_vi: z.string() })),
});
export type VocabExamplesOutput = z.infer<typeof VocabExamplesOutputSchema>;

export function buildVocabExamplesPrompt(input: VocabExamplesInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Từ "${input.word}": tạo 3 câu dùng trong giao tiếp đời thường (không học thuật), level ${input.level}.\n` +
      `JSON: {"sentences":[{"en":"","vi":"","situation_vi":""}]}`,
  };
}

// ---------------------------------------------------------------------------
// 11. Generate flashcards from a word list
// ---------------------------------------------------------------------------

export interface GenerateFlashcardsInput {
  words: string[];
}

export const GenerateFlashcardsOutputSchema = z.object({
  cards: z.array(z.object({ front: z.string(), back: z.string() })),
});
export type GenerateFlashcardsOutput = z.infer<typeof GenerateFlashcardsOutputSchema>;

export function buildGenerateFlashcardsPrompt(input: GenerateFlashcardsInput): PromptMessages {
  return {
    system: buildSystemPrompt("chung"),
    user:
      `Tạo flashcard từ danh sách: ${input.words.join(", ")}. JSON:\n` +
      `{"cards":[{"front":"word + ipa","back":"nghĩa VI + nghĩa EN đơn giản + 1 collocation + 1 ví dụ"}]}`,
  };
}

// ---------------------------------------------------------------------------
// 12. Generate a dictation passage
// ---------------------------------------------------------------------------

export interface GenerateDictationInput {
  n: number;
  level: string;
  topic: string;
}

export const GenerateDictationOutputSchema = z.object({
  sentences: z.array(z.string()),
  focus_sounds: z.array(z.string()).default([]),
});
export type GenerateDictationOutput = z.infer<typeof GenerateDictationOutputSchema>;

export function buildGenerateDictationPrompt(input: GenerateDictationInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Tạo ${input.n} câu dictation level ${input.level} chủ đề ${input.topic}, mỗi câu 6-12 từ, chỉ dùng từ phổ biến.\n` +
      `JSON: {"sentences":["",""],"focus_sounds":["âm luyện trong bài"]}`,
  };
}

// ---------------------------------------------------------------------------
// 13. Generate a leveled reading passage
// ---------------------------------------------------------------------------

export interface GenerateReadingPassageInput {
  wordCount: number;
  level: string;
  topic: string;
}

export const GenerateReadingPassageOutputSchema = z.object({
  title: z.string(),
  passage: z.string(),
  glossary: z
    .array(z.object({ word: z.string(), vi: z.string() }))
    .max(5)
    .default([]),
  questions: z
    .array(
      z.object({
        type: z.literal("tfng"),
        statement: z.string(),
        answer: z.enum(["T", "F", "NG"]),
        explain_vi: z.string(),
      }),
    )
    .max(3)
    .default([]),
});
export type GenerateReadingPassageOutput = z.infer<typeof GenerateReadingPassageOutputSchema>;

export function buildGenerateReadingPassagePrompt(
  input: GenerateReadingPassageInput,
): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Viết bài đọc ${input.wordCount} từ, level ${input.level}, chủ đề ${input.topic}. Kèm 3 câu hỏi.\n` +
      `JSON: {"title":"","passage":"","glossary":[{"word":"","vi":""}] (5 từ khó nhất),\n` +
      `"questions":[{"type":"tfng","statement":"","answer":"T/F/NG","explain_vi":""}]}`,
  };
}

// ---------------------------------------------------------------------------
// 14. Generate an IELTS Speaking Part 2 cue card
// ---------------------------------------------------------------------------

export interface GenerateCueCardInput {
  topic: string;
  level: string;
}

export const GenerateCueCardOutputSchema = z.object({
  topic: z.string(),
  bullets: z.array(z.string()).max(4).default([]),
  idea_keywords: z.array(z.string()).max(4).default([]),
  useful_phrases: z
    .array(z.object({ en: z.string(), vi: z.string() }))
    .max(3)
    .default([]),
});
export type GenerateCueCardOutput = z.infer<typeof GenerateCueCardOutputSchema>;

export function buildGenerateCueCardPrompt(input: GenerateCueCardInput): PromptMessages {
  return {
    system: buildSystemPrompt(input.level),
    user:
      `Tạo cue card IELTS Speaking Part 2 chủ đề ${input.topic}, độ khó ${input.level}.\n` +
      `JSON: {"topic":"Describe...","bullets":["","","",""],\n` +
      `"idea_keywords":[""] (4 gợi ý),"useful_phrases":[{"en":"","vi":""}] (3)}`,
  };
}

// ---------------------------------------------------------------------------
// 15. Roleplay turn (multi-turn conversation practice)
// ---------------------------------------------------------------------------
//
// Unlike the other 14 prompts, roleplay output is natural conversational
// text (with an embedded 💡 tip line), not strict JSON — it's meant to read
// as a real back-and-forth chat. The "output schema" here just wraps the
// raw reply string so callAI's contract stays uniform.

export interface RoleplayTurnInput {
  role: string;
  situation: string;
  level: string;
  conversationHistory: Array<{ speaker: "ai" | "user"; text: string }>;
}

export const RoleplayTurnOutputSchema = z.object({
  reply: z.string(),
});
export type RoleplayTurnOutput = z.infer<typeof RoleplayTurnOutputSchema>;

export function buildRoleplayTurnPrompt(input: RoleplayTurnInput): PromptMessages {
  const historyText = input.conversationHistory
    .map((turn) => `${turn.speaker === "ai" ? "AI" : "Học viên"}: ${turn.text}`)
    .join("\n");

  return {
    system:
      `Bạn đóng vai ${input.role} trong tình huống "${input.situation}". Nói tiếng Anh level ${input.level}, ` +
      "mỗi lượt ≤2 câu + hỏi lại để duy trì hội thoại. Sau MỖI lượt của học viên, thêm dòng cuối:\n" +
      "💡 {gợi ý ngắn tiếng Việt: sửa lỗi hoặc cách nói tự nhiên hơn, 1 câu}.\n" +
      'Sau 8 lượt, kết thúc bằng 3 nhận xét tổng. Trả lời dạng JSON: {"reply":"..."}',
    user: historyText || "(bắt đầu hội thoại)",
  };
}

// ---------------------------------------------------------------------------
// 16. Generate a full lesson from a curriculum entry (content-authoring only)
// ---------------------------------------------------------------------------
//
// Build-time factory prompt used by scripts/generate-lesson.ts, NOT a
// user-facing action. Output schema IS LessonSchema — the model must return a
// complete lesson that passes the same contract as hand-authored content. Two
// existing lessons are passed as few-shot examples. Uses the SMART model.

export interface GenerateLessonInput {
  level: number;
  day: number;
  entry: CurriculumEntry;
  examples: Lesson[];
}

export const GenerateLessonOutputSchema = LessonSchema;
export type GenerateLessonOutput = Lesson;

export function buildGenerateLessonPrompt(input: GenerateLessonInput): PromptMessages {
  const lessonId = `l${input.level}-d${input.day}`;
  const examplesText = input.examples
    .map((ex, i) => `### Ví dụ ${i + 1}:\n${JSON.stringify(ex, null, 2)}`)
    .join("\n\n");

  return {
    system:
      "Bạn là chuyên gia soạn giáo trình tiếng Anh cho người Việt MẤT GỐC (trình độ A1). " +
      "Bạn soạn bài học tương tác, song ngữ Việt-Anh, cực ngắn gọn và thực tế. " +
      "CHỈ trả về JSON hợp lệ đúng cấu trúc lesson, không markdown, không giải thích thêm.",
    user:
      `Soạn bài học ngày ${input.day} của Level ${input.level} theo kế hoạch sau:\n` +
      `${JSON.stringify(input.entry, null, 2)}\n\n` +
      `Học theo đúng ĐỊNH DẠNG JSON của 2 ví dụ dưới đây (cùng cấu trúc block, cùng phong cách song ngữ):\n\n` +
      `${examplesText}\n\n` +
      `RÀNG BUỘC BẮT BUỘC:\n` +
      `- "id" phải đúng bằng "${lessonId}"; "levelId"=${input.level}; "dayNumber"=${input.day}.\n` +
      `- Có đủ các block: theory (song ngữ), vocab (6-8 từ đúng chủ đề "${input.entry.vocabTheme}"), ` +
      `grammar (điểm ngữ pháp "${input.entry.grammarPoint}"), listen (transcript ≤ 40 từ, kèm bài tập), ` +
      `speak (ghi âm), write, quiz (ĐÚNG 5 câu, trộn loại mcq/fill_blank/reorder/dictation/tfng), realLifeTask.\n` +
      `- MỌI exercise phải có trường "explainVi" giải thích bằng tiếng Việt.\n` +
      `- mcq phải có ĐÚNG 4 options; fill_blank phải chứa "___"; dictation phải có audioFile (đặt tạm "/audio/${lessonId}/placeholder.mp3").\n` +
      `- "id" của mỗi block và mỗi exercise phải là duy nhất trong bài.\n` +
      `- Chỉ dùng từ vựng trong phạm vi A1, TRỪ các từ đang được dạy trong bài này.\n` +
      `- Mọi giải thích, mục tiêu, task đều bằng tiếng Việt; nội dung học bằng tiếng Anh.\n` +
      `Trả về DUY NHẤT object JSON của bài học.`,
  };
}
