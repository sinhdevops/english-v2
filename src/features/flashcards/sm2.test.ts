import { describe, expect, it } from "vitest";
import { DEFAULT_EASE, reviewFlashcard } from "./sm2";

const TODAY = new Date("2026-01-01T00:00:00.000Z");

function daysAfterToday(days: number): Date {
  const d = new Date(TODAY);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

describe("reviewFlashcard", () => {
  it("advances a brand-new card (interval 0) to 1 day on 'good'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 0, "good", TODAY);
    expect(result.interval).toBe(1);
    expect(result.dueDate).toEqual(daysAfterToday(1));
  });

  it("keeps a brand-new card due immediately on 'again'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 0, "again", TODAY);
    expect(result.interval).toBe(0);
    expect(result.dueDate).toEqual(daysAfterToday(0));
  });

  it("climbs the learning staircase 1 -> 3 on 'good'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 1, "good", TODAY);
    expect(result.interval).toBe(3);
  });

  it("climbs the learning staircase 3 -> 7 on 'good'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 3, "good", TODAY);
    expect(result.interval).toBe(7);
  });

  it("climbs the learning staircase 7 -> 14 on 'good'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 7, "good", TODAY);
    expect(result.interval).toBe(14);
  });

  it("climbs the learning staircase 14 -> 30 on 'good' (graduates)", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 14, "good", TODAY);
    expect(result.interval).toBe(30);
  });

  it("advances to the next milestone even if the stored interval doesn't land exactly on one", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 5, "good", TODAY);
    expect(result.interval).toBe(7);
  });

  it("uses the good multiplier (x2.5) once graduated past 30 days", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 30, "good", TODAY);
    expect(result.interval).toBe(75);
  });

  it("uses the easy multiplier (x4) once graduated", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 75, "easy", TODAY);
    expect(result.interval).toBe(300);
  });

  it("uses the hard multiplier (x1.2) once graduated", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 75, "hard", TODAY);
    expect(result.interval).toBe(90);
  });

  it("resets a long-graduated card to 0 on 'again'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 300, "again", TODAY);
    expect(result.interval).toBe(0);
    expect(result.dueDate).toEqual(daysAfterToday(0));
  });

  it("stays at interval 0 across consecutive 'again' ratings (idempotent boundary)", () => {
    const first = reviewFlashcard(DEFAULT_EASE, 0, "again", TODAY);
    const second = reviewFlashcard(first.ease, first.interval, "again", TODAY);
    expect(second.interval).toBe(0);
  });

  it("floors ease at 1.3 across repeated 'again' ratings", () => {
    let ease = DEFAULT_EASE;
    let interval = 0;
    for (let i = 0; i < 20; i++) {
      const result = reviewFlashcard(ease, interval, "again", TODAY);
      ease = result.ease;
      interval = result.interval;
    }
    expect(ease).toBeCloseTo(1.3, 5);
  });

  it("increases ease on 'easy' and decreases on 'hard'", () => {
    const easyResult = reviewFlashcard(DEFAULT_EASE, 30, "easy", TODAY);
    const hardResult = reviewFlashcard(DEFAULT_EASE, 30, "hard", TODAY);
    expect(easyResult.ease).toBeGreaterThan(DEFAULT_EASE);
    expect(hardResult.ease).toBeLessThan(DEFAULT_EASE);
  });

  it("leaves ease unchanged on 'good'", () => {
    const result = reviewFlashcard(DEFAULT_EASE, 30, "good", TODAY);
    expect(result.ease).toBe(DEFAULT_EASE);
  });
});
