import { describe, expect, it } from "vitest";
import { LessonSchema } from "./content";

function validLesson() {
  return {
    id: "l1-d1",
    levelId: 1,
    dayNumber: 1,
    title: "Hello! Tôi là ai",
    objectiveVi: "Chào hỏi và giới thiệu tên",
    blocks: [
      {
        id: "b1",
        type: "theory",
        contentVi: "Học cách chào hỏi cơ bản.",
        examples: [{ en: "Hi, I'm Anna.", vi: "Chào, tôi là Anna." }],
      },
      {
        id: "b2",
        type: "vocab",
        items: [
          {
            word: "hello",
            ipa: "/həˈloʊ/",
            meaningVi: "xin chào",
            meaningEnSimple: "a greeting",
            collocations: ["say hello"],
            example: "Hello, how are you?",
          },
        ],
      },
      {
        id: "b3",
        type: "grammar",
        title: "I am / You are",
        formula: "S + am/are + ...",
        explanationVi: "Dùng am với I, are với you.",
        examples: [{ en: "I am Anna." }],
      },
      {
        id: "b4",
        type: "listen",
        audioFile: "/audio/l1-d1/greeting.mp3",
        transcript: "Hi, I'm Anna. Nice to meet you.",
        exercises: [
          {
            id: "e1",
            type: "mcq",
            q: "What does Anna say?",
            options: ["Hi", "Bye", "Sorry", "Please"],
            answerIndex: 0,
            explainVi: "Anna chào bằng 'Hi'.",
          },
        ],
      },
      {
        id: "b5",
        type: "speak",
        promptType: "repeat",
        promptText: "Hi, I'm ___. Nice to meet you.",
        checklist: ["Đọc rõ âm cuối"],
      },
      {
        id: "b6",
        type: "write",
        promptText: "Viết 2 câu giới thiệu bản thân",
        minWords: 5,
        checklist: ["Có tên", "Có lời chào"],
      },
      {
        id: "b7",
        type: "quiz",
        exercises: [
          {
            id: "e2",
            type: "fill_blank",
            q: "Nice to ___ you.",
            answer: "meet",
            acceptAlso: [],
            explainVi: "Cụm cố định 'nice to meet you'.",
          },
          {
            id: "e3",
            type: "reorder",
            words: ["I", "am", "Anna"],
            answer: "I am Anna",
            explainVi: "Thứ tự chủ ngữ - động từ - bổ ngữ.",
          },
          {
            id: "e4",
            type: "dictation",
            audioFile: "/audio/l1-d1/dictation1.mp3",
            answer: "Hello, my name is Anna.",
            explainVi: "Nghe và chép lại chính xác.",
          },
          {
            id: "e5",
            type: "tfng",
            statement: "Anna greets first.",
            answer: "T",
            explainVi: "Anna là người chào trước.",
          },
        ],
      },
      {
        id: "b8",
        type: "realLifeTask",
        taskVi: "Hãy tự giới thiệu bằng tiếng Anh trước gương.",
      },
    ],
  };
}

describe("LessonSchema", () => {
  it("accepts a lesson covering every block and exercise type", () => {
    const result = LessonSchema.safeParse(validLesson());
    expect(result.success).toBe(true);
  });

  it("rejects a fill_blank exercise missing the '___' placeholder", () => {
    const lesson = validLesson();
    const quizBlock = lesson.blocks.find((b) => b.id === "b7") as {
      exercises: Array<{ id: string; q?: string }>;
    };
    const fillBlank = quizBlock.exercises.find((e) => e.id === "e2");
    if (!fillBlank) throw new Error("fixture missing e2");
    fillBlank.q = "Nice to meet you.";

    const result = LessonSchema.safeParse(lesson);
    expect(result.success).toBe(false);
  });

  it("rejects an mcq exercise with fewer than 4 options", () => {
    const lesson = validLesson();
    const listenBlock = lesson.blocks.find((b) => b.id === "b4") as {
      exercises: Array<{ id: string; options?: string[] }>;
    };
    const mcq = listenBlock.exercises.find((e) => e.id === "e1");
    if (!mcq) throw new Error("fixture missing e1");
    mcq.options = ["Hi", "Bye"];

    const result = LessonSchema.safeParse(lesson);
    expect(result.success).toBe(false);
  });
});
