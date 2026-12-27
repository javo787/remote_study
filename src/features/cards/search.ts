/**
 * Finding a card in a long deck. A teacher looks for a card from memory, on a phone, in four languages, so the match is
 * lenient: capitals, accents (ü, ё, й) and the several apostrophes of Uzbek (oʻ, o‘, o’, o') do not matter, and every
 * word typed has to be somewhere on the card (question, answer or note), in any order.
 */

export interface Searchable {
  front: string;
  back: string;
  extra?: string;
}

/** Every character that is written for an apostrophe or a "tutuq belgisi": ' ` ´ ʹ ʻ ʼ ˈ ‘ ’ ‛ ′ */
const APOSTROPHES = /['`\u00B4\u02B9\u02BB\u02BC\u02C8\u2018\u2019\u201B\u2032]/g;

/** The text as it is compared: no capitals, no accents, no apostrophes, one space between words. */
export function foldText(text: string): string {
  return text
    .replace(APOSTROPHES, "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim();
}

/** A card with the place it has in the whole deck and its text ready for comparing. */
export interface Indexed<T> {
  card: T;
  /** Its number in the deck (the first card is 1), which stays the same however the list is narrowed. */
  number: number;
  text: string;
}

/** Folds the text of every card once, so that each key typed only has to look through the folded text. */
export function indexCards<T extends Searchable>(cards: readonly T[]): Array<Indexed<T>> {
  return cards.map((card, i) => ({ card, number: i + 1, text: foldText(`${card.front}\n${card.back}\n${card.extra ?? ""}`) }));
}

/** The cards that contain every word of the query. An empty query finds everything. Symbols are taken as they are. */
export function findCards<T>(index: readonly Indexed<T>[], query: string): ReadonlyArray<Indexed<T>> {
  const words = foldText(query).split(" ").filter(Boolean);
  if (words.length === 0) return index;
  return index.filter((entry) => words.every((word) => entry.text.includes(word)));
}

/** The words to put in the search box to find a card again: the first line of its question, not all of a long one. */
export function queryFor(front: string): string {
  return (front.split("\n").find((line) => line.trim() !== "") ?? "").trim().slice(0, 60);
}
