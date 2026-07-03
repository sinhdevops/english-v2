/**
 * Reduced SM-2 spaced repetition, per plan §5.
 *
 * Two-phase model:
 *  - Learning phase (interval < 30 days, including brand-new cards at 0):
 *    any non-"again" rating advances to the next fixed milestone in
 *    LEARNING_STEPS (1 → 3 → 7 → 14 → 30). This guarantees monotonic
 *    progress even if a card's stored interval doesn't land exactly on a
 *    milestone. "again" always drops the card back to interval 0 (due
 *    immediately) regardless of phase.
 *  - Graduated phase (interval >= 30): growth is exponential via the
 *    fixed per-rating multiplier (hard ×1.2, good ×2.5, easy ×4), applied
 *    directly to the current interval.
 *
 * `ease` is tracked and returned per classic SM-2 convention (down on
 * again/hard, up on easy, floored at 1.3) for display/diagnostics, but the
 * interval math itself uses the fixed rating multipliers above, not ease —
 * the plan specifies literal multipliers per button, not an ease-modulated
 * formula.
 */

export type ReviewRating = "again" | "hard" | "good" | "easy";

export interface FlashcardReviewState {
  ease: number;
  interval: number;
  dueDate: Date;
}

const LEARNING_STEPS = [1, 3, 7, 14, 30] as const;
const GRADUATION_INTERVAL = 30;

const RATING_MULTIPLIER: Record<ReviewRating, number> = {
  again: 0,
  hard: 1.2,
  good: 2.5,
  easy: 4,
};

const EASE_DELTA: Record<ReviewRating, number> = {
  again: -0.2,
  hard: -0.15,
  good: 0,
  easy: 0.15,
};

const MIN_EASE = 1.3;
export const DEFAULT_EASE = 2.5;

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function nextLearningInterval(currentInterval: number): number {
  const next = LEARNING_STEPS.find((step) => step > currentInterval);
  return next ?? GRADUATION_INTERVAL;
}

export function reviewFlashcard(
  ease: number,
  intervalDays: number,
  rating: ReviewRating,
  today: Date = new Date(),
): FlashcardReviewState {
  const newEase = Math.max(MIN_EASE, ease + EASE_DELTA[rating]);

  let newInterval: number;
  if (rating === "again") {
    newInterval = 0;
  } else if (intervalDays < GRADUATION_INTERVAL) {
    newInterval = nextLearningInterval(intervalDays);
  } else {
    newInterval = Math.round(intervalDays * RATING_MULTIPLIER[rating]);
  }

  return {
    ease: newEase,
    interval: newInterval,
    dueDate: addDays(today, newInterval),
  };
}
