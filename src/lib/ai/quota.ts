import { startOfVnDayUtc } from "@/lib/datetime";
import type { AiCacheStore } from "@/lib/ai/cache";
import type { AiKind } from "@/lib/ai/registry";

/**
 * Daily quotas per plan §13 — only the three explicitly rate-limited
 * features. Everything else (quiz/flashcard/dictation/reading/cue-card
 * generation, vocab explanations, mistake analysis, roleplay) is
 * unlimited: those are either cheap, cached at build time, or low-volume
 * by nature, and the plan doesn't call for limiting them.
 */
type QuotaBucket = "essay" | "speaking" | "sentence_fix";

const QUOTA_BUCKET: Partial<Record<AiKind, QuotaBucket>> = {
  grade_writing_task1: "essay",
  grade_writing_task2: "essay",
  grade_speaking: "speaking",
  fix_sentence: "sentence_fix",
};

const QUOTA_LIMIT: Record<QuotaBucket, number> = {
  essay: 2,
  speaking: 3,
  sentence_fix: 10,
};

export interface QuotaCheck {
  ok: boolean;
  bucket: QuotaBucket | null;
  limit: number | null;
  used: number;
}

/** Only counts cache misses (actual AI calls) — cache hits are free and don't consume quota. */
export async function checkQuota(
  store: AiCacheStore,
  userId: string,
  kind: AiKind,
  now: Date = new Date(),
): Promise<QuotaCheck> {
  const bucket = QUOTA_BUCKET[kind] ?? null;
  if (!bucket) {
    return { ok: true, bucket: null, limit: null, used: 0 };
  }

  const limit = QUOTA_LIMIT[bucket];
  const since = startOfVnDayUtc(now);
  // A bucket can span multiple kinds (e.g. "essay" = task1 + task2), and the
  // store records counts per exact kind, so sum across every kind sharing it.
  const kindsInBucket = (Object.keys(QUOTA_BUCKET) as AiKind[]).filter(
    (k) => QUOTA_BUCKET[k] === bucket,
  );
  const counts = await Promise.all(
    kindsInBucket.map((k) => store.countSince(userId, k, since)),
  );
  const used = counts.reduce((total, count) => total + count, 0);
  return { ok: used < limit, bucket, limit, used };
}
