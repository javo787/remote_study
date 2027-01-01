import { studyDay } from "./day";
import { emptyMemory, isDue, previewIntervals, review } from "./scheduler";
import { queueOf, type StateLite } from "./tally";
import { SRS, STATE, type CardMemory, type Intervals, type OfflineAnswer, type QueueCard, type QueueKind } from "./types";

/**
 * A student's "flip" decks as a device keeps them to work offline for days. The server's queue only holds today's cards;
 * with the whole library and the memory of every card, the device cuts tomorrow's queue itself, by the same rules
 * (`queueOf`, FSRS).
 *
 * The device downloads the library once. After that it says what it has, and only what changed comes down
 * (`LibraryRequest` → `LibraryDelta`): edited cards, and the memory of cards answered since.
 */

export interface LibraryDeck {
  id: string;
  title: string;
  newPerDay: number;
  reviewsPerDay: number;
  /** Changes whenever the teacher changes the deck or its cards. */
  version: string;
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
  /** Given back to the server to ask for what changed after this. */
  cursor: string;
  decks: LibraryDeck[];
}

/** What the device already has. Empty on the first sync. */
export interface LibraryRequest {
  since?: string;
  /** Deck id → `version` of the cards on the device. */
  have?: Record<string, string>;
}

export interface DeckDelta extends LibraryDeck {
  /** Every card id in order; sent only when the deck's cards changed (or the device lacks the deck). */
  order?: string[];
  /** All cards for a deck the device lacks, otherwise only new and edited ones. */
  cards: LibraryDeck["cards"];
  /** All memory for a deck the device lacks, otherwise only what changed after `since`. */
  states: Record<string, CardMemory>;
}

export interface LibraryDelta extends Omit<StudyLibrary, "decks"> {
  /** Every deck the student studies: one that is not listed is dropped. */
  decks: DeckDelta[];
}

export function requestFor(library: StudyLibrary | null): LibraryRequest {
  if (!library?.cursor) return {};
  return { since: library.cursor, have: Object.fromEntries(library.decks.map((d) => [d.id, d.version])) };
}

/**
 * The stored library brought up to date. `null` when the changes do not fit what is stored (a card is listed that the
 * device does not have): the caller then asks for everything.
 */
export function mergeLibrary(stored: StudyLibrary | null, delta: LibraryDelta): StudyLibrary | null {
  const decks: LibraryDeck[] = [];
  for (const { order, cards: changed, states, ...meta } of delta.decks) {
    const old = stored?.decks.find((d) => d.id === meta.id);
    if (!old && !order) return null;
    let cards = old?.cards ?? [];
    if (order) {
      const byId = new Map(cards.map((c) => [c.id, c]));
      for (const c of changed) byId.set(c.id, c);
      const next = order.flatMap((id) => byId.get(id) ?? []);
      if (next.length !== order.length) return null;
      cards = next;
    }
    decks.push({ ...meta, cards, states: { ...old?.states, ...states } });
  }
  return { uid: delta.uid, serverNow: delta.serverNow, day: delta.day, cursor: delta.cursor, decks };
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
    return { deck, queue, byId: new Map(deck.cards.map((c) => [c.id, c])) };
  });

  const card = ({ deck, byId }: (typeof plans)[number], id: string, kind: QueueKind): QueueCard => {
    const content = byId.get(id)!;
    const memory = deck.states[id];
    // Worked out only for the card that gets looked at: a queue holds hundreds, and is planned again at every answer.
    let intervals: Intervals | undefined;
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
      get intervals() {
        return (intervals ??= previewIntervals(memory ?? emptyMemory(at), at));
      },
      ...(memory ? { memory } : {}),
    };
  };

  const learning = plans.flatMap((plan) => plan.queue.learning.map((s) => ({ plan, s })));
  learning.sort((a, b) => (a.s.due < b.s.due ? -1 : a.s.due > b.s.due ? 1 : 0));
  return {
    cards: [
      ...learning.map(({ plan, s }) => card(plan, s.cardId, "learning")),
      ...plans.flatMap((plan) => plan.queue.reviews.map((s) => card(plan, s.cardId, "review"))),
      ...plans.flatMap((plan) =>
        plan.deck.cards
          .filter((c) => !plan.deck.states[c.id])
          .slice(0, plan.queue.newLeft)
          .map((c) => card(plan, c.id, "new")),
      ),
    ],
    answeredToday: today ? library.decks.reduce((n, d) => n + d.today.answered, 0) : 0,
  };
}
