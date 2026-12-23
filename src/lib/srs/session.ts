import { SRS, type QueueCard } from "./types";

/**
 * The order the study screen shows cards in. No React in here, so the rules can be tested on their own.
 *
 * A card that was answered "Again" (or is still on a learning step) is not finished for the day: it goes back into the
 * session and returns after its interval, a minute or ten. Cards the student has not touched yet have `availableAt: 0`.
 */
export interface Slot {
  card: QueueCard;
  /** Epoch ms from which the card may be shown; 0 for a card not yet answered in this session. */
  availableAt: number;
}

/**
 * Which slot to show next, as an index, or -1 when nothing should be shown right now.
 *
 * 1. A learning card whose time has come, the longest-overdue first: Anki does the same, because a card that was just
 *    forgotten is worth more when it comes back on time.
 * 2. Otherwise the next card nobody has answered yet, in the order the server sent them.
 * 3. Otherwise the learning card that is due soonest, if it is inside the learn-ahead window, instead of making the
 *    student wait ten minutes with nothing on the screen.
 */
export function nextSlot(slots: readonly Slot[], now: number, learnAheadMs: number = SRS.learnAheadMs): number {
  let dueIndex = -1;
  let dueAt = Infinity;
  let freshIndex = -1;
  let soonIndex = -1;
  let soonAt = Infinity;

  slots.forEach((slot, i) => {
    if (slot.availableAt === 0) {
      if (freshIndex < 0) freshIndex = i;
    } else if (slot.availableAt <= now) {
      if (slot.availableAt < dueAt) [dueIndex, dueAt] = [i, slot.availableAt];
    } else if (slot.availableAt < soonAt) {
      [soonIndex, soonAt] = [i, slot.availableAt];
    }
  });

  if (dueIndex >= 0) return dueIndex;
  if (freshIndex >= 0) return freshIndex;
  return soonIndex >= 0 && soonAt - now <= learnAheadMs ? soonIndex : -1;
}

/** After an answer, does the card come back inside this session? Only when its next interval is short. */
export const returnsToday = (dueInSeconds: number, learnAheadMs: number = SRS.learnAheadMs): boolean => dueInSeconds * 1000 <= learnAheadMs;
