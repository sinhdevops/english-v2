import { describe, expect, it } from "vitest";
import { gradeExercise } from "./grader";
import type { Exercise } from "@/types/content";

describe("gradeExercise: mcq", () => {
  const exercise: Exercise = {
    id: "e1",
    type: "mcq",
    q: "What does Anna say?",
    options: ["Hi", "Bye", "Sorry", "Please"],
    answerIndex: 0,
    explainVi: "Anna chào bằng 'Hi'.",
  };

  it("marks the correct option index as correct", () => {
    const result = gradeExercise(exercise, { type: "mcq", selectedIndex: 0 });
    expect(result.isCorrect).toBe(true);
  });

  it("marks a wrong option index as incorrect", () => {
    const result = gradeExercise(exercise, { type: "mcq", selectedIndex: 1 });
    expect(result.isCorrect).toBe(false);
  });
});

describe("gradeExercise: fill_blank", () => {
  const exercise: Exercise = {
    id: "e2",
    type: "fill_blank",
    q: "Nice to ___ you.",
    answer: "meet",
    acceptAlso: ["meeting"],
    explainVi: "Cụm cố định.",
  };

  it("accepts the exact answer, case-insensitively", () => {
    const result = gradeExercise(exercise, { type: "fill_blank", text: "Meet" });
    expect(result.isCorrect).toBe(true);
  });

  it("accepts an acceptAlso alternative", () => {
    const result = gradeExercise(exercise, { type: "fill_blank", text: "meeting" });
    expect(result.isCorrect).toBe(true);
  });

  it("tolerates trailing punctuation and whitespace", () => {
    const result = gradeExercise(exercise, { type: "fill_blank", text: "  meet. " });
    expect(result.isCorrect).toBe(true);
  });

  it("rejects an unrelated word", () => {
    const result = gradeExercise(exercise, { type: "fill_blank", text: "greet" });
    expect(result.isCorrect).toBe(false);
  });
});

describe("gradeExercise: reorder", () => {
  const exercise: Exercise = {
    id: "e3",
    type: "reorder",
    words: ["I", "am", "Anna"],
    answer: "I am Anna",
    explainVi: "Thứ tự chủ ngữ - động từ - bổ ngữ.",
  };

  it("accepts the correctly ordered words", () => {
    const result = gradeExercise(exercise, { type: "reorder", words: ["I", "am", "Anna"] });
    expect(result.isCorrect).toBe(true);
  });

  it("rejects an incorrect order", () => {
    const result = gradeExercise(exercise, { type: "reorder", words: ["Anna", "am", "I"] });
    expect(result.isCorrect).toBe(false);
  });
});

describe("gradeExercise: tfng", () => {
  const exercise: Exercise = {
    id: "e4",
    type: "tfng",
    statement: "Anna greets first.",
    answer: "T",
    explainVi: "Anna là người chào trước.",
  };

  it("matches the correct T/F/NG answer", () => {
    const result = gradeExercise(exercise, { type: "tfng", answer: "T" });
    expect(result.isCorrect).toBe(true);
  });

  it("rejects a different T/F/NG answer", () => {
    const result = gradeExercise(exercise, { type: "tfng", answer: "F" });
    expect(result.isCorrect).toBe(false);
  });
});

describe("gradeExercise: dictation", () => {
  const exercise: Exercise = {
    id: "e5",
    type: "dictation",
    audioFile: "/audio/l1-d1/dictation1.mp3",
    answer: "Hello my name is Anna",
    explainVi: "Nghe và chép lại chính xác.",
  };

  it("marks every word correct on an exact match", () => {
    const result = gradeExercise(exercise, { type: "dictation", text: "Hello my name is Anna" });
    if (result.type !== "dictation") throw new Error("expected dictation result");
    expect(result.isCorrect).toBe(true);
    expect(result.diff.every((d) => d.status === "correct")).toBe(true);
    expect(result.diff.map((d) => d.word)).toEqual(["hello", "my", "name", "is", "anna"]);
  });

  it("is case-insensitive and punctuation-insensitive", () => {
    const result = gradeExercise(exercise, { type: "dictation", text: "hello, my name is anna." });
    if (result.type !== "dictation") throw new Error("expected dictation result");
    expect(result.isCorrect).toBe(true);
  });

  it("flags a substituted word as 'wrong'", () => {
    const result = gradeExercise(exercise, { type: "dictation", text: "Hello my name is Bob" });
    if (result.type !== "dictation") throw new Error("expected dictation result");
    expect(result.isCorrect).toBe(false);
    const last = result.diff[result.diff.length - 1];
    expect(last).toEqual({ word: "anna", status: "wrong" });
  });

  it("flags an omitted word as 'missing'", () => {
    const result = gradeExercise(exercise, { type: "dictation", text: "Hello name is Anna" });
    if (result.type !== "dictation") throw new Error("expected dictation result");
    expect(result.isCorrect).toBe(false);
    expect(result.diff).toEqual([
      { word: "hello", status: "correct" },
      { word: "my", status: "missing" },
      { word: "name", status: "correct" },
      { word: "is", status: "correct" },
      { word: "anna", status: "correct" },
    ]);
  });

  it("flags an inserted word as 'extra'", () => {
    const result = gradeExercise(exercise, {
      type: "dictation",
      text: "Hello my name is really Anna",
    });
    if (result.type !== "dictation") throw new Error("expected dictation result");
    expect(result.isCorrect).toBe(false);
    expect(result.diff).toEqual([
      { word: "hello", status: "correct" },
      { word: "my", status: "correct" },
      { word: "name", status: "correct" },
      { word: "is", status: "correct" },
      { word: "really", status: "extra" },
      { word: "anna", status: "correct" },
    ]);
  });
});

describe("gradeExercise: type mismatch guard", () => {
  it("throws when the answer type does not match the exercise type", () => {
    const exercise: Exercise = {
      id: "e1",
      type: "mcq",
      q: "?",
      options: ["a", "b", "c", "d"],
      answerIndex: 0,
      explainVi: "x",
    };
    expect(() => gradeExercise(exercise, { type: "tfng", answer: "T" })).toThrow();
  });
});
