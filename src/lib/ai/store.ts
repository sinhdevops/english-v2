import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { AppError } from "@/lib/errors";
import type { AiCacheStore } from "@/lib/ai/cache";

/**
 * Production AiCacheStore backed by `ai_feedback_logs`. Pass the RLS-scoped
 * client from lib/supabase/server.ts (never the admin client — AI calls are
 * always made on behalf of the current user, so RLS should apply normally).
 */
export function createSupabaseAiCacheStore(supabase: SupabaseClient<Database>): AiCacheStore {
  return {
    async get(inputHash) {
      const { data, error } = await supabase
        .from("ai_feedback_logs")
        .select("output, tokens")
        .eq("input_hash", inputHash)
        .maybeSingle();

      if (error) {
        throw new AppError("AI_CACHE_READ_FAILED", error.message);
      }
      if (!data) return null;

      return { output: data.output, tokens: data.tokens };
    },

    async set(entry) {
      const { error } = await supabase.from("ai_feedback_logs").upsert(
        {
          user_id: entry.userId,
          kind: entry.kind,
          input_hash: entry.inputHash,
          input: entry.input,
          output: entry.output as Json,
          tokens: entry.tokens,
        },
        { onConflict: "input_hash" },
      );

      if (error) {
        throw new AppError("AI_CACHE_WRITE_FAILED", error.message);
      }
    },

    async countSince(userId, kind, sinceUtc) {
      const { count, error } = await supabase
        .from("ai_feedback_logs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("kind", kind)
        .gte("created_at", sinceUtc.toISOString());

      if (error) {
        throw new AppError("AI_CACHE_READ_FAILED", error.message);
      }
      return count ?? 0;
    },
  };
}
