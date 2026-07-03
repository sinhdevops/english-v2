import { createHash } from "node:crypto";

/**
 * Cache + quota storage port for lib/ai. Abstracted behind an interface
 * (rather than importing lib/supabase/admin directly) so unit tests can
 * inject an in-memory fake instead of hitting a live database — only
 * `fetch` (the Gemini call) needs mocking per plan §5, not Postgres.
 *
 * The production implementation (features/*'s server actions construct one
 * backed by ai_feedback_logs) is added alongside the server actions in the
 * next delivery.
 */
export interface AiCacheEntry {
  output: unknown;
  tokens: number | null;
}

export interface AiCacheStore {
  get(inputHash: string): Promise<AiCacheEntry | null>;
  set(entry: {
    userId: string;
    kind: string;
    inputHash: string;
    input: string;
    output: unknown;
    tokens: number | null;
  }): Promise<void>;
  /** Count entries for user+kind created at or after `sinceUtc` (a cache-miss count, i.e. actual AI calls). */
  countSince(userId: string, kind: string, sinceUtc: Date): Promise<number>;
}

export function computeInputHash(kind: string, input: unknown): string {
  return createHash("sha256")
    .update(kind + JSON.stringify(input))
    .digest("hex");
}

/** In-memory AiCacheStore for tests and local dev without a database. */
export function createInMemoryAiCacheStore(): AiCacheStore {
  const entries = new Map<
    string,
    { userId: string; kind: string; output: unknown; tokens: number | null; createdAt: Date }
  >();

  return {
    async get(inputHash) {
      const entry = entries.get(inputHash);
      return entry ? { output: entry.output, tokens: entry.tokens } : null;
    },
    async set(entry) {
      entries.set(entry.inputHash, {
        userId: entry.userId,
        kind: entry.kind,
        output: entry.output,
        tokens: entry.tokens,
        createdAt: new Date(),
      });
    },
    async countSince(userId, kind, sinceUtc) {
      let count = 0;
      for (const entry of entries.values()) {
        if (entry.userId === userId && entry.kind === kind && entry.createdAt >= sinceUtc) {
          count++;
        }
      }
      return count;
    },
  };
}
