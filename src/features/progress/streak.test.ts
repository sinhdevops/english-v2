import { describe, expect, it } from "vitest";
import { updateStreak } from "./streak";

describe("updateStreak", () => {
  it("starts a streak at 1 on first-ever activity", () => {
    const result = updateStreak(
      { current: 0, longest: 0, lastActiveDate: null },
      new Date("2026-01-05T10:00:00.000Z"),
    );
    expect(result).toEqual({ current: 1, longest: 1, lastActiveDate: "2026-01-05" });
  });

  it("is idempotent when called again the same VN calendar day", () => {
    const first = updateStreak(
      { current: 0, longest: 0, lastActiveDate: null },
      new Date("2026-01-05T10:00:00.000Z"),
    );
    const second = updateStreak(first, new Date("2026-01-05T15:00:00.000Z"));
    expect(second).toEqual(first);
  });

  it("continues the streak when the last activity was yesterday", () => {
    const state = { current: 3, longest: 5, lastActiveDate: "2026-01-05" };
    const result = updateStreak(state, new Date("2026-01-06T10:00:00.000Z"));
    expect(result).toEqual({ current: 4, longest: 5, lastActiveDate: "2026-01-06" });
  });

  it("raises 'longest' when the continued streak surpasses it", () => {
    const state = { current: 5, longest: 5, lastActiveDate: "2026-01-05" };
    const result = updateStreak(state, new Date("2026-01-06T10:00:00.000Z"));
    expect(result).toEqual({ current: 6, longest: 6, lastActiveDate: "2026-01-06" });
  });

  it("breaks the streak after a gap of 2+ days, but keeps 'longest'", () => {
    const state = { current: 10, longest: 10, lastActiveDate: "2026-01-01" };
    const result = updateStreak(state, new Date("2026-01-04T10:00:00.000Z"));
    expect(result).toEqual({ current: 1, longest: 10, lastActiveDate: "2026-01-04" });
  });

  it("breaks the streak after skipping exactly one day", () => {
    const state = { current: 4, longest: 4, lastActiveDate: "2026-01-05" };
    const result = updateStreak(state, new Date("2026-01-07T10:00:00.000Z"));
    expect(result).toEqual({ current: 1, longest: 4, lastActiveDate: "2026-01-07" });
  });

  it("continues correctly across a year boundary", () => {
    const state = { current: 20, longest: 20, lastActiveDate: "2025-12-31" };
    const result = updateStreak(state, new Date("2026-01-01T10:00:00.000Z"));
    expect(result).toEqual({ current: 21, longest: 21, lastActiveDate: "2026-01-01" });
  });

  it("attributes a late-UTC-night timestamp to the next VN calendar day", () => {
    // 23:30 UTC on Jan 1 = 06:30 on Jan 2 in Asia/Ho_Chi_Minh (UTC+7)
    const result = updateStreak(
      { current: 0, longest: 0, lastActiveDate: null },
      new Date("2026-01-01T23:30:00.000Z"),
    );
    expect(result.lastActiveDate).toBe("2026-01-02");
  });

  it("attributes an early-UTC-morning timestamp to the same VN calendar day", () => {
    // 00:30 UTC on Jan 1 = 07:30 on Jan 1 in Asia/Ho_Chi_Minh (UTC+7)
    const result = updateStreak(
      { current: 0, longest: 0, lastActiveDate: null },
      new Date("2026-01-01T00:30:00.000Z"),
    );
    expect(result.lastActiveDate).toBe("2026-01-01");
  });
});
