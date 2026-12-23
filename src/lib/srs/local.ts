import { emptyMemory, isDue, previewIntervals, review } from "./scheduler";
import type { Slot } from "./session";
import { SRS, type Counts, type Intervals, type NextState, type OfflineAnswer, type QueueCard, type Rating } from "./types";

/**
 * Studying on the device itself. The browser keeps the cards the server sent, schedules them with the same FSRS the
 * server runs, and keeps each answer until the server has it (see study.dal.ts, `syncAnswers`). No browser APIs in
 * here, so every rule can be tested on its own.
 *
 * All times are milliseconds on the server's clock, as the device estimates it (device clock + skew).
 */

/** A card the device holds, with its place in the queue as the server cut it. */
export interface Held extends Slot {
  /** Position in the queue; a card that comes back today keeps it. */
  order: number;
}

/** The cards of a queue the server has just sent. `serverNow` is when the server cut it: learning cards are timed from it. */
export function hold(cards: readonly QueueCard[], serverNow: number, firstOrder = 0): Held[] {
  return cards.map((card, i) => ({ card, order: firstOrder + i, availableAt: card.dueIn > 0 ? serverNow + card.dueIn * 1000 : 0 }));
}

export function countsOf(held: readonly Slot[]): Counts {
  const counts: Counts = { new: 0, learning: 0, review: 0 };
  for (const { card } of held) counts[card.kind] += 1;
  return counts;
}

/** What each answer button would do to this card right now, in seconds: Again, Hard, Good, Easy. */
export function buttonsFor(card: QueueCard, now: number): Intervals {
  const when = new Date(now);
  return previewIntervals(card.memory ?? emptyMemory(when), when);
}

export interface Rated {
  /** What to keep until the server has it. */
  answer: OfflineAnswer;
  /** The card again if it comes back today (a learning step is minutes away); `null` when it is done for the day. */
  back: Held | null;
}

export interface RateInput {
  at: number;
  durationMs: number;
  key: string;
  /** How many other cards are still waiting in the queue. */
  rest: number;
  /** The server had no more cards to send when the queue was loaded. */
  exhausted: boolean;
}

/** An answer sent to the server must be one it accepts (wire.ts), whatever the page did with the clock or the timer. */
const sane = (ms: number): number => (Number.isFinite(ms) ? Math.min(3_600_000, Math.max(0, Math.round(ms))) : 0);

/**
 * The student rated a card in a deck where they judge themselves. The card is scheduled here, with the same FSRS and the
 * same rule for "still due today" as on the server, so what the student sees next is what the server will arrive at.
 * The answer says it was the last one when it leaves the queue empty and there is nothing more to ask the server for.
 */
export function rate(held: Held, rating: Rating, input: RateInput): Rated {
  const when = new Date(input.at);
  const { card } = held;
  const after = review(card.memory ?? emptyMemory(when), rating, when);
  const returns = isDue(after, when);
  const answer: OfflineAnswer = { key: input.key, cardId: card.cardId, rating, durationMs: sane(input.durationMs), at: input.at };
  if (!returns && input.rest === 0 && input.exhausted) answer.last = true;
  if (!returns) return { answer, back: null };

  const due = Date.parse(after.due);
  return {
    answer,
    back: {
      order: held.order,
      availableAt: due,
      card: { ...card, kind: "learning", dueIn: Math.max(0, Math.round((due - input.at) / 1000)), intervals: previewIntervals(after, when), memory: after },
    },
  };
}

/** The server judged a typed answer and said when the card is due again; the card comes back today only if that is soon. */
export function afterTyped(held: Held, next: NextState, at: number): Held | null {
  if (next.dueIn * 1000 > SRS.learnAheadMs) return null;
  return { order: held.order, availableAt: at + next.dueIn * 1000, card: { ...held.card, kind: "learning", dueIn: next.dueIn, intervals: next.intervals } };
}

/** Is a card that was just answered the end of the work? The server decides whether the day is cleared; this is only the claim. */
export const isLast = (rest: number, exhausted: boolean): boolean => rest === 0 && exhausted;

/** An answer counts towards the daily goal only when the card was on the screen long enough to have been read. */
export const isAttentive = (durationMs: number): boolean => durationMs >= SRS.rushedMs;

/** Device clock → server clock. Measured on every answer from the server, kept for the time without one. */
export const measureSkew = (sentAt: number, receivedAt: number, serverNow: number): number => Math.round(serverNow - (sentAt + receivedAt) / 2);

/** The time to put on an answer: the server's clock as estimated, and never behind the previous one, whatever the device clock did. */
export function stamp(deviceNow: number, skew: number, last: number): number {
  return Math.max(Math.round(deviceNow + skew), last + 1);
}
