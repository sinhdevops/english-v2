import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAI } from "@/lib/ai";
import { computeInputHash, createInMemoryAiCacheStore, type AiCacheStore } from "@/lib/ai/cache";

const USER_ID = "00000000-0000-0000-0000-000000000000";

function geminiResponse(jsonText: string, tokens = 42): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: jsonText }] } }],
      usageMetadata: { totalTokenCount: tokens },
    }),
  } as unknown as Response;
}

function geminiErrorResponse(status = 500): Response {
  return { ok: false, status } as unknown as Response;
}

const VALID_EXPLAIN_VOCAB_JSON = JSON.stringify({
  meaning_vi: "xin chào",
  meaning_en_simple: "a greeting",
  ipa: "/həˈloʊ/",
  collocations: ["say hello"],
  example: "Hello, how are you?",
  example_vi: "Xin chào, bạn khỏe không?",
  note_for_vietnamese: "Người Việt hay quên âm /h/ đầu.",
});

describe("callAI", () => {
  let store: AiCacheStore;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = createInMemoryAiCacheStore();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls Gemini and returns validated output on first try", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse(VALID_EXPLAIN_VOCAB_JSON));

    const result = await callAI(
      "explain_vocab",
      { word: "hello", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(result.data.meaning_vi).toBe("xin chào");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("serves the second identical call from cache without calling fetch again", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse(VALID_EXPLAIN_VOCAB_JSON));

    const input = { word: "hello", level: "A1" };
    const first = await callAI("explain_vocab", input, { userId: USER_ID, store });
    const second = await callAI("explain_vocab", input, { userId: USER_ID, store });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries once on malformed JSON and succeeds on the second attempt", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("not valid json"))
      .mockResolvedValueOnce(geminiResponse(VALID_EXPLAIN_VOCAB_JSON));

    const result = await callAI(
      "explain_vocab",
      { word: "hi", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns AI_INVALID_OUTPUT after both attempts fail to produce valid JSON", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("not valid json"))
      .mockResolvedValueOnce(geminiResponse("still not valid"));

    const result = await callAI(
      "explain_vocab",
      { word: "bye", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.code).toBe("AI_INVALID_OUTPUT");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns AI_INVALID_OUTPUT when JSON parses but fails schema validation", async () => {
    fetchMock.mockResolvedValue(geminiResponse(JSON.stringify({ unrelated: true })));

    const result = await callAI(
      "explain_vocab",
      { word: "ok", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.code).toBe("AI_INVALID_OUTPUT");
  });

  it("returns AI_REQUEST_FAILED when the Gemini HTTP call fails", async () => {
    fetchMock.mockResolvedValue(geminiErrorResponse(503));

    const result = await callAI(
      "explain_vocab",
      { word: "err", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.code).toBe("AI_REQUEST_FAILED");
  });

  it("enforces the daily quota for fix_sentence (10/day) without calling fetch once exceeded", async () => {
    for (let i = 0; i < 10; i++) {
      const input = { sentence: `sentence ${i}`, level: "A1" };
      await store.set({
        userId: USER_ID,
        kind: "fix_sentence",
        inputHash: computeInputHash("fix_sentence", input),
        input: JSON.stringify(input),
        output: { corrected: "x", errors: [] },
        tokens: 10,
      });
    }

    const result = await callAI(
      "fix_sentence",
      { sentence: "an eleventh distinct sentence", level: "A1" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.code).toBe("QUOTA_EXCEEDED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shares the 'essay' quota bucket (2/day) across writing task 1 and task 2", async () => {
    await store.set({
      userId: USER_ID,
      kind: "grade_writing_task1",
      inputHash: computeInputHash("grade_writing_task1", { prompt: "p1", essay: "e1" }),
      input: "{}",
      output: {},
      tokens: 10,
    });
    await store.set({
      userId: USER_ID,
      kind: "grade_writing_task2",
      inputHash: computeInputHash("grade_writing_task2", { prompt: "p2", essay: "e2" }),
      input: "{}",
      output: {},
      tokens: 10,
    });

    const result = await callAI(
      "grade_writing_task1",
      { prompt: "p3 distinct", essay: "e3 distinct" },
      { userId: USER_ID, store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.code).toBe("QUOTA_EXCEEDED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not enforce a quota for kinds outside the configured buckets (e.g. generate_quiz)", async () => {
    const validQuizJson = JSON.stringify({
      questions: [
        { type: "mcq", q: "?", options: ["a", "b", "c", "d"], answer: 0, explain_vi: "x" },
      ],
    });
    fetchMock.mockResolvedValue(geminiResponse(validQuizJson));

    for (let i = 0; i < 15; i++) {
      const result = await callAI(
        "generate_quiz",
        { lessonSummary: `summary ${i}` },
        { userId: USER_ID, store },
      );
      expect(result.ok).toBe(true);
    }
  });
});
