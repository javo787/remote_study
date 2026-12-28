import { recentStudyDays } from "./day";
import { keepsStreak, type DayTotals } from "./streak";

/** What the store keeps of one student's day on one deck. */
export interface StudyDayFacts {
  day: string;
  learns: number;
  reviews: number;
  rushed: number;
  ms: number;
  cleared: boolean;
}

export const WEEK_DAYS = 7;

/**
 * A student's last seven study days with flashcards, as a parent is told about them: how many of the days were real
 * practice, and how long it took altogether. A day counts by the rule of the student's own streak: ten answers that
 * were not rushed (all decks together), or a queue that was cleared. A day with a few cards does not count, but its
 * minutes do.
 */
export function cardsWeek(records: readonly StudyDayFacts[], at: Date | number): { days: number; minutes: number } {
  const week = new Set(recentStudyDays(WEEK_DAYS, at));
  const byDay = new Map<string, DayTotals>();
  let ms = 0;
  for (const r of records) {
    if (!week.has(r.day)) continue;
    const total = byDay.get(r.day) ?? { answers: 0, cleared: false };
    total.answers += Math.max(0, r.learns + r.reviews - r.rushed);
    total.cleared ||= r.cleared;
    byDay.set(r.day, total);
    ms += r.ms;
  }
  return { days: [...byDay.values()].filter(keepsStreak).length, minutes: Math.round(ms / 60_000) };
}
