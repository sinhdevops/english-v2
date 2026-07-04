import { z } from "zod";
import "server-only";
import { serverEnv } from "@/lib/env";
import { AppError, err, ok, type Result } from "@/lib/errors";
import { type AiCacheStore, computeInputHash } from "@/lib/ai/cache";
import { checkQuota } from "@/lib/ai/quota";
import { AI_REGISTRY, type AiInputMap, type AiKind, type AiOutputMap } from "@/lib/ai/registry";

export type { AiKind, AiInputMap, AiOutputMap } from "@/lib/ai/registry";
export type { AiCacheStore } from "@/lib/ai/cache";
export { createInMemoryAiCacheStore } from "@/lib/ai/cache";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Transient upstream statuses worth retrying: 429 (rate limit) and 5xx
 * (500/502/503/504 — "model overloaded" is a frequent 503 on the free tier).
 * A 4xx other than 429 is a real client error and is not retried.
 */
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_GEMINI_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = [500, 1500];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const GeminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ text: z.string() })).min(1),
        }),
      }),
    )
    .min(1),
  usageMetadata: z.object({ totalTokenCount: z.number() }).optional(),
});

/**
 * Low-level Gemini call. Exported so build-time scripts (e.g.
 * scripts/generate-lesson.ts) can reuse the exact request plumbing and drive
 * their own validate/retry loop, instead of callAI's generic one-shot retry.
 */
export async function callGemini(
  model: string,
  system: string,
  user: string,
): Promise<{ text: string; tokens: number | null }> {
  const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${serverEnv.AI_API_KEY}`;
  const body = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: user }] }],
    systemInstruction: { parts: [{ text: system }] },
    generationConfig: { responseMimeType: "application/json" },
  });

  // Retry transient rate-limit / overload responses with backoff; a
  // non-retryable status (or the final attempt) throws immediately.
  let response: Response | null = null;
  for (let attempt = 0; attempt < MAX_GEMINI_ATTEMPTS; attempt++) {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (response.ok) break;
    const isLastAttempt = attempt === MAX_GEMINI_ATTEMPTS - 1;
    if (!RETRYABLE_STATUSES.has(response.status) || isLastAttempt) {
      throw new AppError(
        "AI_REQUEST_FAILED",
        `Gemini request failed with status ${response.status}`,
      );
    }
    await sleep(RETRY_BACKOFF_MS[attempt] ?? 1500);
  }
  if (!response) {
    throw new AppError("AI_REQUEST_FAILED", "Gemini request produced no response");
  }

  const json: unknown = await response.json();
  const parsed = GeminiResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError("AI_REQUEST_FAILED", "Unexpected Gemini response shape");
  }

  const text = parsed.data.candidates[0]?.content.parts[0]?.text;
  if (text === undefined) {
    throw new AppError("AI_REQUEST_FAILED", "Gemini response had no text content");
  }

  return { text, tokens: parsed.data.usageMetadata?.totalTokenCount ?? null };
}

const RETRY_INSTRUCTION =
  "Kết quả JSON trước không hợp lệ. CHỈ trả JSON hợp lệ đúng cấu trúc yêu cầu, không markdown.";

export interface CallAiContext {
  userId: string;
  store: AiCacheStore;
}

/**
 * Dispatches one of the 15 AI prompts by `kind`: checks the cache, enforces
 * the daily quota (cache hits are free), calls Gemini, validates the JSON
 * output against the kind's Zod schema (one retry on malformed JSON), then
 * writes the cache entry.
 *
 * `ctx.store` must be supplied by the caller (no default) — lib/ai stays
 * fully offline-testable and has no hidden dependency on a live database.
 */
export async function callAI<K extends AiKind>(
  kind: K,
  input: AiInputMap[K],
  ctx: CallAiContext,
): Promise<Result<AiOutputMap[K]>> {
  const entry = AI_REGISTRY[kind];
  const inputHash = computeInputHash(kind, input);

  const cached = await ctx.store.get(inputHash);
  if (cached) {
    const parsedCache = entry.outputSchema.safeParse(cached.output);
    if (parsedCache.success) {
      return ok(parsedCache.data);
    }
    // Cached blob doesn't match the current schema (e.g. schema changed) — fall through to a fresh call.
  }

  const quota = await checkQuota(ctx.store, ctx.userId, kind);
  if (!quota.ok) {
    return err("QUOTA_EXCEEDED", `Daily quota reached for "${quota.bucket}" (${quota.limit}/day)`);
  }

  try {
    const messages = entry.buildPrompt(input);
    const model = entry.tier === "smart" ? serverEnv.AI_MODEL_SMART : serverEnv.AI_MODEL_CHEAP;

    const attempt = async (extraInstruction?: string) => {
      const userText = extraInstruction ? `${messages.user}\n\n${extraInstruction}` : messages.user;
      const { text, tokens } = await callGemini(model, messages.system, userText);

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        return null;
      }

      const parsedOutput = entry.outputSchema.safeParse(parsedJson);
      return parsedOutput.success ? { data: parsedOutput.data, tokens } : null;
    };

    const firstTry = await attempt();
    const result = firstTry ?? (await attempt(RETRY_INSTRUCTION));

    if (!result) {
      return err("AI_INVALID_OUTPUT", `Gemini did not return valid JSON for "${kind}" after retry`);
    }

    await ctx.store.set({
      userId: ctx.userId,
      kind,
      inputHash,
      input: JSON.stringify(input),
      output: result.data,
      tokens: result.tokens,
    });

    return ok(result.data);
  } catch (error) {
    if (error instanceof AppError) {
      return err(error.code, error.message);
    }
    const message = error instanceof Error ? error.message : "Unknown AI error";
    return err("AI_REQUEST_FAILED", message);
  }
}
