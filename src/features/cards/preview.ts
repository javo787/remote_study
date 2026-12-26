import type { AnswerMode, QueueCard } from "@/lib/srs/types";

/**
 * How many cards of a deck the preview takes: what a student meets in the first days, not the whole deck. A deck of five
 * thousand cards is not sent to a page that is only looking.
 */
export const PREVIEW_LIMIT = 50;

/** A card of a deck, as the person who writes the deck sees it. */
export interface PreviewCard {
  id: string;
  front: string;
  back: string;
  extra?: string;
}

export interface PreviewDeck {
  id: string;
  title: string;
  mode: AnswerMode;
}

/**
 * The card as the study screen gets it for a student who has never answered it, so that the preview puts on the screen
 * what that student sees. In a typed deck the answer is not part of it: it is held back until the answer has been typed.
 */
export function asQueueCard(card: PreviewCard, deck: PreviewDeck): QueueCard {
  return {
    cardId: card.id,
    deckId: deck.id,
    deckTitle: deck.title,
    mode: deck.mode,
    kind: "new",
    front: card.front,
    ...(deck.mode === "flip" ? { back: card.back } : {}),
    ...(deck.mode === "flip" && card.extra ? { extra: card.extra } : {}),
    dueIn: 0,
    intervals: [0, 0, 0, 0],
  };
}

/** The cards the preview shows, and how many the deck has. */
export function takePreview<T>(cards: readonly T[], limit = PREVIEW_LIMIT): { shown: T[]; total: number } {
  return { shown: cards.slice(0, limit), total: cards.length };
}
