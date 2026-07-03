#!/usr/bin/env tsx
/**
 * Reads content/, validates every file against the content contract
 * (src/types/content.ts), and upserts into Supabase via the service-role
 * client. Idempotent: re-running never duplicates rows (upsert by id, or by
 * the (word, level_id) / (title, level_id) unique constraints for
 * vocabularies/grammar_points).
 *
 * Usage: pnpm seed:content
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { LevelSchema, LessonSchema, type Exercise, type Lesson } from "../src/types/content";
import { createAdminClient } from "../src/lib/supabase/admin";
import type { Json } from "../src/types/database";

const CONTENT_DIR = path.resolve(__dirname, "../content");
const PUBLIC_DIR = path.resolve(__dirname, "../public");

function audioFileExists(audioFile: string): boolean {
  return existsSync(path.join(PUBLIC_DIR, audioFile.replace(/^\//, "")));
}

/**
 * Warning-level zod refinement: reports any `audioFile` that points at a
 * missing file on disk, but never fails validation (no ctx.addIssue) — a
 * lesson can be seeded before its audio has been generated. Run gen-audio to
 * clear the warnings.
 */
const LessonSchemaWithAudioWarning = LessonSchema.superRefine((lesson) => {
  for (const block of lesson.blocks) {
    const files: string[] = [];
    if (block.type === "vocab") {
      for (const item of block.items) if (item.audioFile) files.push(item.audioFile);
    } else if (block.type === "listen") {
      files.push(block.audioFile);
      for (const ex of block.exercises) if (ex.type === "dictation") files.push(ex.audioFile);
    } else if (block.type === "quiz") {
      for (const ex of block.exercises) if (ex.type === "dictation") files.push(ex.audioFile);
    }
    for (const file of files) {
      if (!audioFileExists(file)) {
        console.warn(`  [audio warning] ${lesson.id}: missing ${file}`);
      }
    }
  }
});

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, "utf-8"));
}

function loadLevels() {
  const raw = readJson(path.join(CONTENT_DIR, "levels.json"));
  const parsed = z.array(LevelSchema).safeParse(raw);
  if (!parsed.success) {
    console.error(`content/levels.json failed validation:\n${parsed.error.message}`);
    process.exit(1);
  }
  return parsed.data;
}

function loadLessons(): Lesson[] {
  const dir = path.join(CONTENT_DIR, "lessons");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  const lessons: Lesson[] = [];

  for (const file of files) {
    const raw = readJson(path.join(dir, file));
    const parsed = LessonSchemaWithAudioWarning.safeParse(raw);
    if (!parsed.success) {
      console.error(`content/lessons/${file} failed validation:\n${parsed.error.message}`);
      process.exit(1);
    }
    lessons.push(parsed.data);
  }
  return lessons;
}

/**
 * Splits an Exercise into the exercises table's {question, answer} jsonb
 * columns. submitExercise() (features/exercises/actions.ts) reassembles
 * them with `{ id, type, ...question, ...answer }` before grading, so the
 * split itself is just a storage convention — field names must not overlap.
 */
function splitExercise(ex: Exercise): {
  question: Record<string, unknown>;
  answer: Record<string, unknown>;
} {
  switch (ex.type) {
    case "mcq":
      return {
        question: { q: ex.q, options: ex.options },
        answer: { answerIndex: ex.answerIndex, explainVi: ex.explainVi },
      };
    case "fill_blank":
      return {
        question: { q: ex.q },
        answer: { answer: ex.answer, acceptAlso: ex.acceptAlso, explainVi: ex.explainVi },
      };
    case "reorder":
      return {
        question: { words: ex.words },
        answer: { answer: ex.answer, explainVi: ex.explainVi },
      };
    case "dictation":
      return {
        question: { audioFile: ex.audioFile },
        answer: { answer: ex.answer, explainVi: ex.explainVi },
      };
    case "tfng":
      return {
        question: { statement: ex.statement },
        answer: { answer: ex.answer, explainVi: ex.explainVi },
      };
  }
}

async function main() {
  const levels = loadLevels();
  const lessons = loadLessons();
  const supabase = createAdminClient();

  const { error: levelsError } = await supabase.from("levels").upsert(
    levels.map((level) => ({
      id: level.id,
      name: level.name,
      description: level.description,
      order_num: level.orderNum,
      unlock_criteria: level.unlockCriteria as Json,
    })),
    { onConflict: "id" },
  );
  if (levelsError) throw new Error(`Seeding levels failed: ${levelsError.message}`);
  console.log(`Seeded ${levels.length} levels`);

  const { error: lessonsError } = await supabase.from("lessons").upsert(
    lessons.map((lesson) => ({
      id: lesson.id,
      level_id: lesson.levelId,
      day_number: lesson.dayNumber,
      title: lesson.title,
      type: "lesson",
      content: lesson as unknown as Json,
    })),
    { onConflict: "id" },
  );
  if (lessonsError) throw new Error(`Seeding lessons failed: ${lessonsError.message}`);
  console.log(`Seeded ${lessons.length} lessons`);

  const vocabRows = lessons.flatMap((lesson) =>
    lesson.blocks
      .filter((block) => block.type === "vocab")
      .flatMap((block) =>
        block.items.map((item) => ({
          word: item.word,
          ipa: item.ipa,
          meaning_vi: item.meaningVi,
          meaning_en: item.meaningEnSimple,
          collocations: item.collocations as unknown as Json,
          example: item.example,
          audio_url: item.audioFile ?? null,
          level_id: lesson.levelId,
        })),
      ),
  );
  if (vocabRows.length > 0) {
    const { error } = await supabase
      .from("vocabularies")
      .upsert(vocabRows, { onConflict: "word,level_id" });
    if (error) throw new Error(`Seeding vocabularies failed: ${error.message}`);
  }
  console.log(`Seeded ${vocabRows.length} vocabulary entries`);

  const grammarRows = lessons.flatMap((lesson) =>
    lesson.blocks
      .filter((block) => block.type === "grammar")
      .map((block) => ({
        title: block.title,
        level_id: lesson.levelId,
        explanation_md: block.explanationVi,
        examples: block.examples as unknown as Json,
        common_mistakes: [] as unknown as Json,
      })),
  );
  if (grammarRows.length > 0) {
    const { error } = await supabase
      .from("grammar_points")
      .upsert(grammarRows, { onConflict: "title,level_id" });
    if (error) throw new Error(`Seeding grammar_points failed: ${error.message}`);
  }
  console.log(`Seeded ${grammarRows.length} grammar points`);

  const exerciseRows = lessons.flatMap((lesson) =>
    lesson.blocks
      .filter((block) => block.type === "listen" || block.type === "quiz")
      .flatMap((block) => {
        const skill = block.type === "listen" ? "listening" : "mixed";
        return block.exercises.map((ex) => {
          const { question, answer } = splitExercise(ex);
          return {
            id: `${lesson.id}:${ex.id}`,
            lesson_id: lesson.id,
            type: ex.type,
            question: question as Json,
            answer: answer as Json,
            skill,
          };
        });
      }),
  );
  if (exerciseRows.length > 0) {
    const { error } = await supabase.from("exercises").upsert(exerciseRows, { onConflict: "id" });
    if (error) throw new Error(`Seeding exercises failed: ${error.message}`);
  }
  console.log(`Seeded ${exerciseRows.length} exercises`);

  console.log("Seed complete.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
