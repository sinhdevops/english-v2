import { addDaysToDateString, vnDateString } from "@/lib/datetime";

/**
 * Streak update from a `progress_logs`-style "user was active" event.
 *
 * "Today" is computed in Asia/Ho_Chi_Minh (UTC+7, no DST — a fixed offset is
 * safe and avoids relying on ICU tz data). Rules:
 *  - already active today (same VN calendar date) -> no change, idempotent
 *  - active yesterday (VN date) -> streak continues, current += 1
 *  - otherwise (first ever activity, or a gap of >= 2 days) -> streak resets to 1
 * `longest` only ever grows.
 */

export interface StreakState {
  current: number;
  longest: number;
  lastActiveDate: string; // YYYY-MM-DD, Asia/Ho_Chi_Minh calendar date
}

export function updateStreak(
  state: { current: number; longest: number; lastActiveDate: string | null },
  now: Date = new Date(),
): StreakState {
  const today = vnDateString(now);

  if (state.lastActiveDate === today) {
    return { current: state.current, longest: state.longest, lastActiveDate: today };
  }

  const yesterday = addDaysToDateString(today, -1);
  if (state.lastActiveDate === yesterday) {
    const current = state.current + 1;
    return { current, longest: Math.max(state.longest, current), lastActiveDate: today };
  }

  return { current: 1, longest: Math.max(state.longest, 1), lastActiveDate: today };
}
