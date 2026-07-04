#!/usr/bin/env tsx
/**
 * Content factory: turns a curriculum entry into a full, schema-valid lesson
 * JSON using the SMART model, with 2 existing lessons as few-shot examples.
 *
 *   pnpm generate:lesson --level 1 --day 4
 *   pnpm generate:lesson --level 1 --days 4-10
 *
 * Per lesson: build prompt -> callGemini -> validate against LessonSchema.
 * On validation failure, retry ONCE with the zod error fed back to the model.
 * Still failing -> write the raw output to content/_rejected/ for review and
 * continue the batch (never crash the whole run). After the batch, rebuilds
 * the audio manifest so new lessons get canonical audioFile paths, and prints
 * a token/cost estimate.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  CurriculumSchema,
  LessonSchema,
  type CurriculumEntry,
  type Lesson,
} from "../src/types/content";
import { AI_REGISTRY } from "../src/lib/ai/registry";
import { callGemini } from "../src/lib/ai";
import { serverEnv } from "../src/lib/env";

const REPO_ROOT = path.resolve(__dirname, "..");
const CURRICULUM_DIR = path.join(REPO_ROOT, "content", "curriculum");
const LESSONS_DIR = path.join(REPO_ROOT, "content", "lessons");
const REJECTED_DIR = path.join(REPO_ROOT, "content", "_rejected");

// Gemini 2.5 Flash list price (USD / 1M tokens) for a rough estimate only —
// the SMART tier runs on flash for a free/near-free setup (pro is not on the
// free tier). Adjust if you switch AI_MODEL_SMART to a billed pro model.
const PRICE_INPUT_PER_M = 0.3;
const PRICE_OUTPUT_PER_M = 2.5;
// We only get a combined totalTokenCount back, so assume a 70/30 in/out split.
const BLENDED_PRICE_PER_M = 0.7 * PRICE_INPUT_PER_M + 0.3 * PRICE_OUTPUT_PER_M;

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

function parseDays(): number[] {
  const single = arg("day");
  if (single) return [Number(single)];
  const range = arg("days");
  if (range) {
    const [a, b] = range.split("-").map(Number);
    if (a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b)) {
      throw new Error(`--days must be like "4-10", got "${range}"`);
    }
    const out: number[] = [];
    for (let d = a; d <= b; d++) out.push(d);
    return out;
  }
  throw new Error("Provide --day N or --days A-B");
}

function loadCurriculum(level: number) {
  const file = path.join(CURRICULUM_DIR, `level-${level}.json`);
  const parsed = CurriculumSchema.safeParse(JSON.parse(readFileSync(file, "utf-8")));
  if (!parsed.success) throw new Error(`${file} invalid:\n${parsed.error.message}`);
  return parsed.data;
}

function loadExampleLessons(): Lesson[] {
  return ["l1-d1", "l1-d2"].map((id) => {
    const parsed = LessonSchema.safeParse(
      JSON.parse(readFileSync(path.join(LESSONS_DIR, `${id}.json`), "utf-8")),
    );
    if (!parsed.success) throw new Error(`example ${id} invalid:\n${parsed.error.message}`);
    return parsed.data;
  });
}

interface GenOutcome {
  day: number;
  status: "ok" | "rejected";
  tokens: number;
}

async function generateOne(
  level: number,
  day: number,
  entry: CurriculumEntry,
  examples: Lesson[],
): Promise<GenOutcome> {
  const model =
    AI_REGISTRY.generate_lesson.tier === "smart"
      ? serverEnv.AI_MODEL_SMART
      : serverEnv.AI_MODEL_CHEAP;
  const { system, user } = AI_REGISTRY.generate_lesson.buildPrompt({ level, day, entry, examples });

  let tokensUsed = 0;
  let lastRaw = "";
  let lastError = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const userText =
      attempt === 1
        ? user
        : `${user}\n\nLần trước bạn trả về JSON KHÔNG hợp lệ với lỗi validate sau. Hãy sửa đúng:\n${lastError}`;

    const { text, tokens } = await callGemini(model, system, userText);
    tokensUsed += tokens ?? 0;
    lastRaw = text;

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      lastError = "Output không phải JSON hợp lệ.";
      continue;
    }

    const parsed = LessonSchema.safeParse(json);
    if (parsed.success) {
      const outFile = path.join(LESSONS_DIR, `l${level}-d${day}.json`);
      writeFileSync(outFile, JSON.stringify(parsed.data, null, 2) + "\n", "utf-8");
      console.log(
        `  ✓ day ${day} -> content/lessons/l${level}-d${day}.json (${tokensUsed} tokens)`,
      );
      return { day, status: "ok", tokens: tokensUsed };
    }
    lastError = parsed.error.message;
    console.warn(`  … day ${day} attempt ${attempt} failed validation`);
  }

  mkdirSync(REJECTED_DIR, { recursive: true });
  const rejectFile = path.join(REJECTED_DIR, `l${level}-d${day}.json`);
  writeFileSync(rejectFile, lastRaw, "utf-8");
  writeFileSync(rejectFile.replace(/\.json$/, ".error.txt"), lastError, "utf-8");
  console.error(
    `  ✗ day ${day} REJECTED -> content/_rejected/l${level}-d${day}.json (see .error.txt)`,
  );
  return { day, status: "rejected", tokens: tokensUsed };
}

async function main() {
  const level = Number(arg("level") ?? "1");
  const days = parseDays();
  const curriculum = loadCurriculum(level);
  const examples = loadExampleLessons();

  console.log(
    `Generating level ${level}, days ${days.join(", ")} (model ${serverEnv.AI_MODEL_SMART})`,
  );
  const outcomes: GenOutcome[] = [];

  for (const day of days) {
    const entry = curriculum.entries.find((e) => e.day === day);
    if (!entry) {
      console.error(`  ✗ day ${day}: no curriculum entry, skipping`);
      continue;
    }
    if (existsSync(path.join(LESSONS_DIR, `l${level}-d${day}.json`))) {
      console.log(`  · day ${day}: already exists, skipping (delete the file to regenerate)`);
      continue;
    }
    outcomes.push(await generateOne(level, day, entry, examples));
  }

  const ok = outcomes.filter((o) => o.status === "ok");
  if (ok.length > 0) {
    console.log("\nRebuilding audio manifest for new lessons…");
    execSync("pnpm exec tsx scripts/extract-audio-manifest.ts", {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
  }

  const totalTokens = outcomes.reduce((s, o) => s + o.tokens, 0);
  const estCost = (totalTokens / 1_000_000) * BLENDED_PRICE_PER_M;
  console.log("\n=== Batch report ===");
  console.log(
    `  generated: ${ok.length}, rejected: ${outcomes.filter((o) => o.status === "rejected").length}`,
  );
  console.log(`  total tokens: ${totalTokens}`);
  console.log(
    `  est. cost: ~$${estCost.toFixed(4)} (${serverEnv.AI_MODEL_SMART}, ~70/30 in/out assumption)`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
