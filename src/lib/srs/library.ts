import { studyDay } from "./day";
import { emptyMemory, isDue, previewIntervals, review } from "./scheduler";
import { queueOf, type StateLite } from "./tally";
import { SRS, STATE, type CardMemory, type OfflineAnswer, type QueueCard, type QueueKind } from "./types";

/**
 * A student's "flip" decks as a device keeps them to work offline for days. The server's queue only holds today's cards;
 * with the whole library and the memory of every card, the device cuts tomorrow's queue itself, by the same rules
 * (`queueOf`, FSRS). When the server can be reached again, its queue and library replace these.
 */

export interface LibraryDeck {
  id: string;
  title: string;
  newPerDay: number;
  reviewsPerDay: number;
  /** What was done on `StudyLibrary.day`; another day starts from zero. */
  today: { newCards: number; reviews: number; answered: number };
  /** In the order the teacher wrote them: new cards are met in this order. */
  cards: Array<{ id: string; front: string; back: string; extra?: string }>;
  /** Cards the student has answered at least once. */
  states: Record<string, CardMemory>;
}

export interface StudyLibrary {
  uid: string;
  serverNow: number;
  /** The study day the `today` numbers belong to. */
  day: string;
  decks: LibraryDeck[];
}

const sameDay = (library: StudyLibrary, at: number) => library.day === studyDay(at);

/** Records an answer given on the device. Applying the same answer twice changes nothing. */
export function applyAnswer(library: StudyLibrary, answer: OfflineAnswer): boolean {
  const deck = library.decks.find((d) => d.cards.some((c) => c.id === answer.cardId));
  if (!deck) return false;
  const when = new Date(answer.at);
  const before = deck.states[answer.cardId];
  if (before?.lastReview && answer.at <= Date.parse(before.lastReview)) return false;
  if (before && !isDue(before, when)) return false;

  if (!sameDay(library, answer.at)) {
    // An answer from before the day the numbers are about moves the card, and leaves the numbers alone.
    if (studyDay(answer.at) < library.day) {
      deck.states[answer.cardId] = review(before ?? emptyMemory(when), answer.rating, when);
      return true;
    }
    library.day = studyDay(answer.at);
    for (const d of library.decks) d.today = { newCards: 0, reviews: 0, answered: 0 };
  }
  deck.states[answer.cardId] = review(before ?? emptyMemory(when), answer.rating, when);
  if (!before) deck.today.newCards += 1;
  else if (before.state === STATE.review) deck.today.reviews += 1;
  if (answer.durationMs >= SRS.rushedMs) deck.today.answered += 1;
  return true;
}

/** Today's queue, in the server's order: learning steps (longest overdue first), then reviews, then new cards. */
export function planDay(library: StudyLibrary, now: number): { cards: QueueCard[]; answeredToday: number } {
  const at = new Date(now);
  const today = sameDay(library, now);
  const plans = library.decks.map((deck) => {
    const states: StateLite[] = deck.cards.flatMap((c) => {
      const m = deck.states[c.id];
      return m ? [{ cardId: c.id, state: m.state, due: m.due, scheduledDays: m.scheduledDays }] : [];
    });
    const queue = queueOf({ newPerDay: deck.newPerDay, reviewsPerDay: deck.reviewsPerDay, cardCount: deck.cards.length }, states, states.length, today ? deck.today : undefined, at);
    return { deck, queue };
  });

  const card = (deck: LibraryDeck, id: string, kind: QueueKind): QueueCard => {
    const content = deck.cards.find((c) => c.id === id)!;
    const memory = deck.states[id];
    return {
      cardId: id,
      deckId: deck.id,
      deckTitle: deck.title,
      mode: "flip",
      kind,
      front: content.front,
      back: content.back,
      ...(content.extra ? { extra: content.extra } : {}),
      dueIn: kind === "learning" && memory ? Math.max(0, Math.round((Date.parse(memory.due) - now) / 1000)) : 0,
      intervals: previewIntervals(memory ?? emptyMemory(at), at),
      ...(memory ? { memory } : {}),
    };
  };

  const learning = plans.flatMap(({ deck, queue }) => queue.learning.map((s) => ({ deck, s })));
  learning.sort((a, b) => (a.s.due < b.s.due ? -1 : a.s.due > b.s.due ? 1 : 0));
  return {
    cards: [
      ...learning.map(({ deck, s }) => card(deck, s.cardId, "learning")),
      ...plans.flatMap(({ deck, queue }) => queue.reviews.map((s) => card(deck, s.cardId, "review"))),
      ...plans.flatMap(({ deck, queue }) =>
        deck.cards
          .filter((c) => !deck.states[c.id])
          .slice(0, queue.newLeft)
          .map((c) => card(deck, c.id, "new")),
      ),
    ],
    answeredToday: today ? library.decks.reduce((n, d) => n + d.today.answered, 0) : 0,
  };
}
