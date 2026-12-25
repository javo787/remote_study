import { cardKey, type ParsedCard } from "@/lib/cards/import";
import { DECK_LIMITS } from "@/lib/srs/types";
import { parseStyles, type Styles } from "./css";
import { hiddenByCloze, renderTemplate, type RenderContext } from "./template";
import { htmlToText, type Reading } from "./text";
import type { AnkiCard, AnkiCollection, AnkiNote, AnkiNotetype } from "./package";

/**
 * From what Anki stores (notes, the templates that make cards of them, decks) to what this platform stores (a front, a
 * back and an optional note per card, as plain text). Each card is built the way Anki would show it: the template of
 * its note type is filled in with the note's fields; the question is what that gives, the answer is what follows the
 * line `<hr id=answer>`. Cloze cards become "sentence with […]" -> "what was hidden", with the whole sentence as the note.
 */
export interface DeckChoice {
  id: string;
  /** `Parent::Child`. */
  name: string;
  /** Cards in it and in the decks inside it. */
  cards: number;
}

export interface Conversion {
  cards: ParsedCard[];
  /** How many cards the chosen deck(s) hold in Anki. */
  found: number;
  /** Cards that were not carried over, by reason. */
  left: { empty: number; tooLong: number; duplicate: number; unsupported: number };
  /** Pictures and sounds in the notes that were not carried over. */
  media: { images: number; sounds: number };
  /** The selection is too big to look through (see `MAX_CARDS`); nothing was converted. */
  tooMany: boolean;
}

/**
 * More cards than this in one selection and it is turned away. A deck here holds 1000, and turning every card of a big
 * selection into text takes memory that a small server does not have to spare (measured: about 150 MB for 15 000 cards).
 */
export const MAX_CARDS = 5_000;

const ANSWER = /<hr\s+id\s*=\s*["']?answer["']?\s*\/?>/i;
const ancestors = (name: string) => name.split("::").map((_, i, parts) => parts.slice(0, i + 1).join("::"));

/** The decks to offer: everything that has cards in it or in a deck below it, parents before children. */
export function listDecks(collection: AnkiCollection): DeckChoice[] {
  const own = new Map<string, number>();
  for (const card of collection.cards) own.set(card.deck, (own.get(card.deck) ?? 0) + 1);
  const inside = new Map<string, number>();
  for (const deck of collection.decks.values()) {
    const count = own.get(deck.id) ?? 0;
    if (count) for (const name of ancestors(deck.name)) inside.set(name, (inside.get(name) ?? 0) + count);
  }
  return [...collection.decks.values()]
    .filter((deck) => (inside.get(deck.name) ?? 0) > 0)
    .map((deck) => ({ id: deck.id, name: deck.name, cards: inside.get(deck.name)! }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** The deck and the decks inside it, by id. */
function within(collection: AnkiCollection, deckId: string): Set<string> {
  const deck = collection.decks.get(deckId);
  const ids = new Set<string>();
  if (!deck) return ids;
  const prefix = `${deck.name}::`;
  for (const other of collection.decks.values()) if (other.name === deck.name || other.name.startsWith(prefix)) ids.add(other.id);
  return ids;
}

interface Built {
  front: string;
  back: string;
  extra: string;
  images: number;
  sounds: number;
}

/** Unique, in order. */
const unique = (pieces: string[]) => pieces.filter((piece, i) => piece && pieces.indexOf(piece) === i);

function build(card: AnkiCard, note: AnkiNote, type: AnkiNotetype, deckName: string, reading: Reading): Built | null {
  // A cloze note type has one template; the card's number says which cloze it is about.
  const template = type.cloze ? type.templates[0] : type.templates[card.ord];
  if (!template) return null;
  const values = new Map<string, string>();
  type.fields.forEach((name, i) => values.set(name, note.fields[i] ?? ""));
  // Image Occlusion cards are a picture with parts covered: nothing of them is text.
  if (type.cloze && [...values.values()].some((value) => value.includes("image-occlusion:"))) return null;

  const special = { Tags: note.tags, Type: type.name, Deck: deckName, Subdeck: deckName.split("::").pop() ?? deckName, Card: template.name };
  const context = (side: "front" | "back", more: Record<string, string> = {}): RenderContext => ({
    side,
    field: (name) => values.get(name),
    special: { ...special, ...more },
    cloze: type.cloze ? card.ord + 1 : undefined,
    found: { hints: [], cloze: [] },
  });

  const asked = context("front");
  const questionHtml = renderTemplate(template.front, asked);
  const answeredHtml = renderTemplate(template.back, context("back", { FrontSide: questionHtml }));
  const split = ANSWER.exec(answeredHtml);
  // Without the line, the back is the template again with the question left out of it.
  const answerHtml = split ? answeredHtml.slice(split.index + split[0].length) : renderTemplate(template.back, context("back", { FrontSide: "" }));

  const question = htmlToText(questionHtml, reading);
  const answer = htmlToText(answerHtml, reading);
  // A hint is a clue Anki keeps behind a link, and a closed `<details>` is one kept behind a tap; here both become
  // the note, unless the card already says it.
  const hints = asked.found.hints.map((hint) => htmlToText(hint).text).filter((hint) => hint && !answer.text.includes(hint));
  const tucked = [...(question.details ?? []), ...(answer.details ?? [])].filter((piece) => !answer.text.includes(piece) && !question.text.includes(piece));
  const clues = unique([...hints, ...tucked]);

  if (type.cloze) {
    const hidden = hiddenByCloze(asked.found.cloze, card.ord + 1).map((part) => htmlToText(part).text).filter(Boolean);
    return {
      front: question.text,
      back: hidden.join("; "),
      // The whole text with the answer in place, and whatever else the back shows (Anki's "Back Extra").
      extra: unique([answer.text, ...clues]).join("\n"),
      images: Math.max(question.images, answer.images),
      sounds: Math.max(question.sounds, answer.sounds),
    };
  }
  return {
    front: question.text,
    back: answer.text,
    extra: clues.join("\n"),
    images: question.images + answer.images,
    sounds: question.sounds + answer.sounds,
  };
}

/** The cards of one deck (and the decks inside it), or of everything when `deckId` is null. */
export function convertCollection(collection: AnkiCollection, deckId: string | null): Conversion {
  const left = { empty: 0, tooLong: 0, duplicate: 0, unsupported: 0 };
  const media = { images: 0, sounds: 0 };
  const ids = deckId === null ? null : within(collection, deckId);
  const selected = collection.cards.filter((card) => !ids || ids.has(card.deck));
  const result: Conversion = { cards: [], found: selected.length, left, media, tooMany: selected.length > MAX_CARDS };
  if (result.tooMany) return result;

  const notes = new Map<string, AnkiNote>();
  for (const note of collection.notes(new Set(selected.map((card) => card.nid)))) notes.set(note.id, note);

  const seen = new Set<string>();
  // The CSS of a note type is read once; `budget` keeps a file made to be slow to read from being so.
  const styles = new Map<string, Styles>();
  const budget = { left: 200_000 };
  // A note's pictures and sounds are counted once, however many cards it makes (the most that any of them shows).
  const noteMedia = new Map<string, { images: number; sounds: number }>();
  for (const card of selected) {
    const note = notes.get(card.nid);
    const type = note && collection.notetypes.get(note.type);
    if (type && !styles.has(type.id)) styles.set(type.id, parseStyles(type.css));
    const reading: Reading | null = type ? { styles: styles.get(type.id)!, body: ["card", `card${card.ord + 1}`], budget } : null;
    const built = note && type && reading ? build(card, note, type, collection.decks.get(card.deck)?.name ?? "", reading) : null;
    if (!note || !built) {
      left.unsupported++;
      continue;
    }
    const before = noteMedia.get(note.id) ?? { images: 0, sounds: 0 };
    noteMedia.set(note.id, { images: Math.max(before.images, built.images), sounds: Math.max(before.sounds, built.sounds) });
    const { front, back, extra } = built;
    if (!front || !back) {
      left.empty++;
    } else if (front.length > DECK_LIMITS.front || back.length > DECK_LIMITS.back) {
      left.tooLong++;
    } else if (seen.has(cardKey(front, back))) {
      left.duplicate++;
    } else {
      seen.add(cardKey(front, back));
      // A note that does not fit is dropped; the card itself is still worth having.
      const keep = extra && extra !== back && extra !== front && extra.length <= DECK_LIMITS.extra;
      result.cards.push({ front, back, ...(keep ? { extra } : {}) });
    }
  }
  for (const { images, sounds } of noteMedia.values()) {
    media.images += images;
    media.sounds += sounds;
  }
  return result;
}
