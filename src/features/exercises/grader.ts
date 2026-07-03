import { z } from "zod";
import type { Exercise } from "@/types/content";

/**
 * Client-safe grading for all 5 exercise types. Pure and deterministic so it
 * can run both in the browser (instant feedback) and on the server (source
 * of truth for user_exercise_results).
 */

export const UserAnswerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mcq"), selectedIndex: z.number().int().min(0) }),
  z.object({ type: z.literal("fill_blank"), text: z.string() }),
  z.object({ type: z.literal("reorder"), words: z.array(z.string()) }),
  z.object({ type: z.literal("tfng"), answer: z.enum(["T", "F", "NG"]) }),
  z.object({ type: z.literal("dictation"), text: z.string() }),
]);
export type UserAnswer = z.infer<typeof UserAnswerSchema>;

export interface WordDiff {
  word: string;
  status: "correct" | "wrong" | "missing" | "extra";
}

export type GradeResult =
  | { type: "mcq" | "fill_blank" | "reorder" | "tfng"; isCorrect: boolean }
  | { type: "dictation"; isCorrect: boolean; diff: WordDiff[] };

/** trim, lowercase, strip punctuation, collapse whitespace — Vietnamese-diacritic-safe. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, "")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizedEquals(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

export function gradeExercise(exercise: Exercise, answer: UserAnswer): GradeResult {
  if (exercise.type !== answer.type) {
    throw new Error(`Answer type "${answer.type}" does not match exercise type "${exercise.type}"`);
  }

  switch (exercise.type) {
    case "mcq": {
      const a = answer as Extract<UserAnswer, { type: "mcq" }>;
      return { type: "mcq", isCorrect: a.selectedIndex === exercise.answerIndex };
    }
    case "fill_blank": {
      const a = answer as Extract<UserAnswer, { type: "fill_blank" }>;
      const accepted = [exercise.answer, ...exercise.acceptAlso];
      return {
        type: "fill_blank",
        isCorrect: accepted.some((acc) => normalizedEquals(acc, a.text)),
      };
    }
    case "reorder": {
      const a = answer as Extract<UserAnswer, { type: "reorder" }>;
      return { type: "reorder", isCorrect: normalizedEquals(a.words.join(" "), exercise.answer) };
    }
    case "tfng": {
      const a = answer as Extract<UserAnswer, { type: "tfng" }>;
      return { type: "tfng", isCorrect: a.answer === exercise.answer };
    }
    case "dictation": {
      const a = answer as Extract<UserAnswer, { type: "dictation" }>;
      const expectedWords = normalize(exercise.answer).split(" ").filter(Boolean);
      const userWords = normalize(a.text).split(" ").filter(Boolean);
      const diff = diffWords(expectedWords, userWords);
      return { type: "dictation", isCorrect: diff.every((d) => d.status === "correct"), diff };
    }
  }
}

// ---------------------------------------------------------------------------
// Word-level diff for dictation, via a small hand-written LCS.
// ---------------------------------------------------------------------------

function computeLcs(a: string[], b: string[]): string[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const row = dp[i];
      const nextRow = dp[i + 1];
      if (!row || !nextRow) continue;
      row[j] =
        a[i] === b[j] ? (nextRow[j + 1] ?? 0) + 1 : Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
    }
  }

  const lcs: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      lcs.push(a[i] as string);
      i++;
      j++;
    } else {
      const down = dp[i + 1]?.[j] ?? 0;
      const right = dp[i]?.[j + 1] ?? 0;
      if (down >= right) {
        i++;
      } else {
        j++;
      }
    }
  }
  return lcs;
}

/** Pairs up a run of expected/user words that fell between two LCS anchors. */
function alignHunk(expectedHunk: string[], userHunk: string[]): WordDiff[] {
  const result: WordDiff[] = [];
  const len = Math.max(expectedHunk.length, userHunk.length);
  for (let p = 0; p < len; p++) {
    const expectedWord = expectedHunk[p];
    const userWord = userHunk[p];
    if (expectedWord !== undefined && userWord !== undefined) {
      result.push({ word: expectedWord, status: "wrong" });
    } else if (expectedWord !== undefined) {
      result.push({ word: expectedWord, status: "missing" });
    } else if (userWord !== undefined) {
      result.push({ word: userWord, status: "extra" });
    }
  }
  return result;
}

function diffWords(expected: string[], user: string[]): WordDiff[] {
  const lcs = computeLcs(expected, user);
  const result: WordDiff[] = [];
  let i = 0;
  let j = 0;
  let k = 0;

  while (i < expected.length || j < user.length) {
    if (k < lcs.length && expected[i] === lcs[k] && user[j] === lcs[k]) {
      result.push({ word: lcs[k] as string, status: "correct" });
      i++;
      j++;
      k++;
      continue;
    }

    let i2 = i;
    while (i2 < expected.length && !(k < lcs.length && expected[i2] === lcs[k])) i2++;
    let j2 = j;
    while (j2 < user.length && !(k < lcs.length && user[j2] === lcs[k])) j2++;

    result.push(...alignHunk(expected.slice(i, i2), user.slice(j, j2)));
    i = i2;
    j = j2;
  }

  return result;
}
