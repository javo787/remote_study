import { addDays } from "@/lib/date";
import { SRS } from "./types";

/** What a student did on one study day, all decks together. */
export interface DayTotals {
  /** Answers that were not rushed: a card tapped through in a blink is not studying. */
  answers: number;
  /** The queue was empty after the last answer of the day. */
  cleared: boolean;
}

export const keepsStreak = (day: DayTotals | undefined): boolean => !!day && (day.cleared || day.answers >= SRS.streakMinAnswers);

/**
 * Consecutive study days that kept the streak, ending today. A day that is not over yet cannot break it:
 * until today counts, the streak is whatever yesterday left.
 */
export function streakOf(days: ReadonlyMap<string, DayTotals>, today: string): { days: number; todayCounts: boolean } {
  const todayCounts = keepsStreak(days.get(today));
  let cursor = todayCounts ? today : addDays(today, -1);
  let n = 0;
  while (keepsStreak(days.get(cursor)) && n < 1000) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return { days: n, todayCounts };
}
