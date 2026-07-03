#!/usr/bin/env tsx
/**
 * Audio source-of-truth. Scans content/lessons/*.json, and for every place
 * the schema carries an `audioFile` (vocab word pronunciation, listen-block
 * transcript, dictation-exercise answer) it:
 *   1. computes a canonical path `{lessonId}/{blockIndex}-{kind}-{slug}.mp3`,
 *   2. writes that path back into the lesson JSON's `audioFile` field (so the
 *      lesson files and the manifest can never drift), and
 *   3. emits a manifest row `{ file, text, voice, rate }`.
 *
 * The manifest is consumed by scripts/gen-audio/generate.py.
 *
 * Note on scope: the plan also lists vocab `example` and speak `sampleAnswer`
 * as candidate audio, but LessonSchema has no field to reference those files,
 * so generating them would orphan the mp3s. Only the three schema-backed
 * audioFile slots are emitted. Extend the schema first if example/sample
 * audio is wanted later.
 *
 * Usage: pnpm exec tsx scripts/extract-audio-manifest.ts [--lesson l1-d4]
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { LessonSchema, type Lesson } from "../src/types/content";

const CONTENT_LESSONS_DIR = path.resolve(__dirname, "../content/lessons");
const MANIFEST_PATH = path.resolve(__dirname, "../content/audio-manifest.json");

const VOICE_PRIMARY = "en-US-AriaNeural";
// en-GB-RyanNeural is reserved for dialogue/second-speaker content; no current
// block type is tagged as dialogue, so every row uses the primary voice for now.
const RATE_BY_LEVEL: Record<number, string> = { 1: "-15%" };
const DEFAULT_RATE = "+0%";

export interface AudioManifestEntry {
  file: string; // relative to public/audio/, e.g. "l1-d1/1-vocab-hello.mp3"
  text: string;
  voice: string;
  rate: string;
}

function slug(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** Mutates the lesson in place, setting canonical audioFile paths, and returns manifest rows. */
function processLesson(lesson: Lesson): AudioManifestEntry[] {
  const rate = RATE_BY_LEVEL[lesson.levelId] ?? DEFAULT_RATE;
  const entries: AudioManifestEntry[] = [];

  lesson.blocks.forEach((block, blockIndex) => {
    if (block.type === "vocab") {
      block.items.forEach((item) => {
        const file = `${lesson.id}/${blockIndex}-vocab-${slug(item.word)}.mp3`;
        item.audioFile = `/audio/${file}`;
        entries.push({ file, text: item.word, voice: VOICE_PRIMARY, rate });
      });
    } else if (block.type === "listen") {
      const file = `${lesson.id}/${blockIndex}-listen.mp3`;
      block.audioFile = `/audio/${file}`;
      entries.push({ file, text: block.transcript, voice: VOICE_PRIMARY, rate });
      block.exercises.forEach((ex) => {
        if (ex.type === "dictation") {
          const dfile = `${lesson.id}/${blockIndex}-dictation-${slug(ex.id)}.mp3`;
          ex.audioFile = `/audio/${dfile}`;
          entries.push({ file: dfile, text: ex.answer, voice: VOICE_PRIMARY, rate });
        }
      });
    } else if (block.type === "quiz") {
      block.exercises.forEach((ex) => {
        if (ex.type === "dictation") {
          const dfile = `${lesson.id}/${blockIndex}-dictation-${slug(ex.id)}.mp3`;
          ex.audioFile = `/audio/${dfile}`;
          entries.push({ file: dfile, text: ex.answer, voice: VOICE_PRIMARY, rate });
        }
      });
    }
  });

  return entries;
}

function main() {
  const targetLesson = process.argv.includes("--lesson")
    ? process.argv[process.argv.indexOf("--lesson") + 1]
    : null;

  const files = readdirSync(CONTENT_LESSONS_DIR)
    .filter((f) => f.endsWith(".json"))
    .filter((f) => !targetLesson || f === `${targetLesson}.json`);

  const manifest: AudioManifestEntry[] = [];

  for (const file of files) {
    const filePath = path.join(CONTENT_LESSONS_DIR, file);
    const parsed = LessonSchema.safeParse(JSON.parse(readFileSync(filePath, "utf-8")));
    if (!parsed.success) {
      console.error(`content/lessons/${file} failed validation:\n${parsed.error.message}`);
      process.exit(1);
    }

    const lesson = parsed.data;
    manifest.push(...processLesson(lesson));
    writeFileSync(filePath, JSON.stringify(lesson, null, 2) + "\n", "utf-8");
  }

  // When targeting one lesson, merge into the existing manifest instead of truncating it.
  let finalManifest = manifest;
  if (targetLesson) {
    try {
      const existing = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8")) as AudioManifestEntry[];
      const kept = existing.filter((e) => !e.file.startsWith(`${targetLesson}/`));
      finalManifest = [...kept, ...manifest];
    } catch {
      // no existing manifest — use what we just built
    }
  }

  finalManifest.sort((a, b) => a.file.localeCompare(b.file));
  writeFileSync(MANIFEST_PATH, JSON.stringify(finalManifest, null, 2) + "\n", "utf-8");
  console.log(
    `Wrote ${finalManifest.length} audio entries to content/audio-manifest.json` +
      (targetLesson ? ` (merged lesson ${targetLesson})` : ` (${files.length} lessons)`),
  );
}

main();
