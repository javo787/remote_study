import { applyAnswer, planDay, type StudyLibrary } from "@/lib/srs/library";
import { countsOf, hold, stamp } from "@/lib/srs/local";
import { nextSlot } from "@/lib/srs/session";
import type { Counts, OfflineAnswer, QueueCard, Rating } from "@/lib/srs/types";
import { keys, type Storage } from "./storage";

/**
 * Studying on the phone. The library the server sent last, plus every answer given since, is the truth: the day's queue
 * is planned from it with the server's own rules (lib/srs), so a student can study for days without a connection.
 * An answer is one small row; the library itself is rewritten only when the server sends a new one.
 */

export interface StoredAnswer {
  answer: OfflineAnswer;
  /** The server has it, but the library on the phone is older than that: keep applying it, stop sending it. */
  sent: boolean;
}

export interface Clock {
  /** Server clock minus the phone's, ms. */
  skew: number;
  /** The time on the last answer: the next is stamped after it, whatever the phone's clock does. */
  lastAt: number;
}

export const readClock = async (storage: Storage, uid: string): Promise<Clock> => (await storage.read<Clock>(keys.clock(uid))) ?? { skew: 0, lastAt: 0 };

/** The library with the answers given since it was sent; `null` before the first sync. */
export async function loadLibrary(storage: Storage, uid: string): Promise<StudyLibrary | null> {
  const library = await storage.read<StudyLibrary>(keys.library(uid));
  if (!library) return null;
  for (const { value } of await storage.list<StoredAnswer>(keys.answers(uid))) applyAnswer(library, value.answer);
  return library;
}

export interface Turn {
  card: QueueCard | null;
  /** Left today, in the deck being studied (or in all of them). */
  left: Counts;
  /** Careful answers today, all decks together. */
  answeredToday: number;
}

export function nextTurn(library: StudyLibrary, now: number, deckId?: string): Turn {
  const all = planDay(library, now);
  const scope = deckId ? planDay({ ...library, decks: library.decks.filter((d) => d.id === deckId) }, now) : all;
  const held = hold(scope.cards, now);
  const index = nextSlot(held, now);
  return { card: held[index]?.card ?? null, left: countsOf(held), answeredToday: all.answeredToday };
}

/** The student rated a card. Keeps the answer and moves the card in `library` (changed in place). */
export async function answerCard(
  storage: Storage,
  uid: string,
  library: StudyLibrary,
  input: { cardId: string; rating: Rating; durationMs: number; key: string; deviceNow: number },
): Promise<OfflineAnswer | null> {
  const clock = await readClock(storage, uid);
  const at = stamp(input.deviceNow, clock.skew, clock.lastAt);
  const durationMs = Math.min(3_600_000, Math.max(0, Math.round(input.durationMs) || 0));
  const answer: OfflineAnswer = { key: input.key, cardId: input.cardId, rating: input.rating, durationMs, at };
  if (!applyAnswer(library, answer)) return null;
  // The end of the day's work: the server checks, and marks the day as cleared for the streak.
  if (!planDay(library, at).cards.length) answer.last = true;
  await storage.write(keys.answer(uid, at, answer.key), { answer, sent: false } satisfies StoredAnswer);
  await storage.write(keys.clock(uid), { ...clock, lastAt: at } satisfies Clock);
  return answer;
}

export const unsentAnswers = async (storage: Storage, uid: string) => (await storage.list<StoredAnswer>(keys.answers(uid))).filter((r) => !r.value.sent);
