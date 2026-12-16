import { isDue, isMastered } from "./scheduler";
import { STATE, type Counts, type StateCode } from "./types";

/**
 * What is left to do today in one deck, worked out from plain data. The student's queue and the teacher's board are
 * both built from this, so they can never disagree about whether somebody has finished.
 */

/** The part of a card's memory the count needs. */
export interface StateLite {
  cardId: string;
  state: StateCode;
  due: string;
  scheduledDays: number;
}

/** What the student has already done in this deck today. */
export interface DayLite {
  newCards: number;
  reviews: number;
}

export interface DeckLimits {
  newPerDay: number;
  reviewsPerDay: number;
  cardCount: number;
}

export interface Queue {
  /** Learning cards that are due, the longest overdue first. */
  learning: StateLite[];
  /** Review cards to do today (after the daily limit), the longest overdue first. */
  reviews: StateLite[];
  /** Review cards that are due, before the daily limit. */
  reviewsDue: number;
  /** New cards that may still be met today. */
  newLeft: number;
  left: Counts;
}

export interface Tally extends Queue {
  /** Cards the student has answered at least once. */
  seen: number;
  mastered: number;
}

const byDue = (a: StateLite, b: StateLite) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0);

/**
 * Today's queue from the cards that are due (anything else in the list is ignored) and the number of cards the student
 * has met so far. Loading only the due cards is what keeps a student's every screen cheap.
 */
export function queueOf(deck: DeckLimits, due: readonly StateLite[], seen: number, today: DayLite | undefined, at: Date): Queue {
  const learning: StateLite[] = [];
  const reviewDue: StateLite[] = [];
  for (const s of due) {
    if (!isDue(s, at)) continue;
    (s.state === STATE.review ? reviewDue : learning).push(s);
  }
  learning.sort(byDue);
  reviewDue.sort(byDue);

  const reviewRoom = Math.max(0, deck.reviewsPerDay - (today?.reviews ?? 0));
  const reviews = reviewDue.slice(0, reviewRoom);
  const newLeft = Math.max(0, Math.min(deck.newPerDay - (today?.newCards ?? 0), deck.cardCount - seen));

  return { learning, reviews, reviewsDue: reviewDue.length, newLeft, left: { new: newLeft, learning: learning.length, review: reviews.length } };
}

/** The same from every card the student has met. */
export function tally(deck: DeckLimits, states: readonly StateLite[], today: DayLite | undefined, at: Date): Tally {
  return { seen: states.length, mastered: states.filter(isMastered).length, ...queueOf(deck, states, states.length, today, at) };
}

export const sumCounts = (list: readonly Counts[]): Counts =>
  list.reduce((all, c) => ({ new: all.new + c.new, learning: all.learning + c.learning, review: all.review + c.review }), { new: 0, learning: 0, review: 0 });

export const totalOf = (c: Counts): number => c.new + c.learning + c.review;

/** How a student stands today: nothing to do, everything done, partly done, or not started. */
export type TodayStatus = "done" | "started" | "idle" | "none";

export function todayStatus(workLeft: number, answersToday: number): TodayStatus {
  if (workLeft === 0) return answersToday > 0 ? "done" : "none";
  return answersToday > 0 ? "started" : "idle";
}
