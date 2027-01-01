import "server-only";
import { cardKey, parseCards, type ImportIssue, type ParsedCard } from "@/lib/cards/import";
import { studyDay } from "@/lib/srs/day";
import { DECK_LIMITS, type AnswerMode } from "@/lib/srs/types";
import { assertPermission } from "@/server/auth";
import { getStore, newId, patch } from "@/server/db";
import type { CardRecord, DeckStatus } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { notifyUsers } from "@/server/notify";
import { CardsError, assertCourse, assertOpenCourse, iso, managedCourses, openCourses, ownDeck } from "./cards.core";

/**
 * Card decks: what a teacher or a mentor writes for a course. Students never reach these functions (they need
 * `cards:manage`); what they study is read in study.dal.ts, and only from published decks of their own courses.
 */

type Range = { min: number; max: number };
const clamp = (n: number, { min, max }: Range) => Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));

/** Mongo stores an `undefined` field as null; the records never have such fields. */
const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

/* -------------------------------------------------------------------------- */
/* Decks                                                                      */
/* -------------------------------------------------------------------------- */

/** Where a new deck, or a copy of one, can go. A course that was sent back to its teacher is not on the list. */
export async function listCardCourseOptions(): Promise<Array<{ id: string; title: string }>> {
  const user = await assertPermission("cards:manage");
  return (await openCourses(user)).map((c) => ({ id: c.id, title: c.title }));
}

export interface ManagedDeckRow {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  status: DeckStatus;
  answerMode: AnswerMode;
  cards: number;
  /** Students on the course. */
  students: number;
  /** Of them, how many answered a card of this deck today. */
  studiedToday: number;
}

export async function listManagedDecks(now = new Date()): Promise<ManagedDeckRow[]> {
  const user = await assertPermission("cards:manage");
  const courses = await managedCourses(user);
  if (!courses.length) return [];
  const { decks, enrollments, studyDays } = await getStore();
  const rows = await decks.find({ courseId: { $in: courses.map((c) => c.id) } }, { sort: { createdAt: -1 } });
  if (!rows.length) return [];

  const courseIds = [...new Set(rows.map((d) => d.courseId))];
  const [enrolled, today] = await Promise.all([
    enrollments.find({ courseId: { $in: courseIds } }, { fields: ["courseId"] }),
    studyDays.find({ courseId: { $in: courseIds }, day: studyDay(now) }, { fields: ["deckId"] }),
  ]);
  const students = new Map<string, number>();
  for (const e of enrolled) students.set(e.courseId, (students.get(e.courseId) ?? 0) + 1);
  const studied = new Map<string, number>();
  for (const d of today) studied.set(d.deckId, (studied.get(d.deckId) ?? 0) + 1);
  const titles = new Map(courses.map((c) => [c.id, c.title]));

  return rows.map((d) => ({
    id: d.id,
    title: d.title,
    courseId: d.courseId,
    courseTitle: titles.get(d.courseId) ?? "",
    status: d.status,
    answerMode: d.answerMode,
    cards: d.cardCount,
    students: students.get(d.courseId) ?? 0,
    studiedToday: studied.get(d.id) ?? 0,
  }));
}

export interface DeckInput {
  courseId: string;
  title: string;
  description?: string;
  answerMode: AnswerMode;
  newPerDay: number;
  reviewsPerDay: number;
}

export async function saveDeck(deckId: string | null, input: DeckInput, now = new Date()): Promise<string> {
  const user = await assertPermission("cards:manage");
  const existing = deckId ? (await ownDeck(deckId, "cards:manage")).deck : null;
  // A deck that is already written stays editable wherever it is; a new one goes only where decks are taken.
  await (existing ? assertCourse : assertOpenCourse)(user, input.courseId);
  // Students' progress is filed under the course: a deck stays where it was written (copy it to use it elsewhere).
  if (existing && existing.courseId !== input.courseId) throw new CardsError("locked");

  const fields = {
    title: input.title.trim().slice(0, DECK_LIMITS.title),
    description: input.description?.trim().slice(0, DECK_LIMITS.description) || undefined,
    answerMode: input.answerMode === "type" ? ("type" as const) : ("flip" as const),
    newPerDay: clamp(input.newPerDay, DECK_LIMITS.newPerDay),
    reviewsPerDay: clamp(input.reviewsPerDay, DECK_LIMITS.reviewsPerDay),
  };
  const { decks } = await getStore();
  if (existing) {
    await decks.update({ id: existing.id }, patch({ ...fields, updatedAt: iso(now) }));
    return existing.id;
  }
  const id = newId("dk");
  await decks.insert(clean({ ...fields, id, courseId: input.courseId, status: "draft" as const, cardCount: 0, createdBy: user.id, createdAt: iso(now), updatedAt: iso(now) }));
  return id;
}

export async function getDeckForEdit(deckId: string) {
  const { deck } = await ownDeck(deckId, "cards:manage");
  const { cardStates } = await getStore();
  return {
    id: deck.id,
    status: deck.status,
    cards: deck.cardCount,
    /** Somebody has already studied it: the course can no longer change. */
    started: (await cardStates.count({ deckId })) > 0,
    input: {
      courseId: deck.courseId,
      title: deck.title,
      description: deck.description,
      answerMode: deck.answerMode,
      newPerDay: deck.newPerDay,
      reviewsPerDay: deck.reviewsPerDay,
    } satisfies DeckInput,
  };
}

/** The header of a deck's pages. */
export async function getDeckHead(deckId: string) {
  const { deck, course } = await ownDeck(deckId, "cards:manage");
  return { id: deck.id, title: deck.title, description: deck.description, status: deck.status, answerMode: deck.answerMode, cards: deck.cardCount, courseId: course.id, courseTitle: course.title };
}

/** Publishing needs at least one card; the first time, the students of the course are told. */
export async function setDeckStatus(deckId: string, status: DeckStatus, now = new Date()): Promise<void> {
  const { deck, course } = await ownDeck(deckId, "cards:manage");
  const { decks, cards, enrollments } = await getStore();
  if (status === "published" && (await cards.count({ deckId })) === 0) throw new CardsError("noCards");
  const first = status === "published" && !deck.publishedAt;
  await decks.update({ id: deckId }, { $set: { status, updatedAt: iso(now), ...(first ? { publishedAt: iso(now) } : {}) } });
  if (first) {
    const students = await enrollments.find({ courseId: deck.courseId }, { fields: ["studentId"] });
    notifyUsers(students.map((e) => e.studentId), { kind: "deck-new", params: { course: course.title, title: deck.title }, url: "/dashboard/cards" });
  }
}

/** The deck, its cards and everything the students did with them (the answer log expires on its own). */
export async function deleteDeck(deckId: string): Promise<void> {
  await ownDeck(deckId, "cards:manage");
  const { decks, cards, cardStates, studyDays } = await getStore();
  await Promise.all([cardStates.remove({ deckId }, { many: true }), studyDays.remove({ deckId }, { many: true }), cards.remove({ deckId }, { many: true })]);
  await decks.remove({ id: deckId });
}

/** A draft copy of the deck, with all its cards, for another course (or the same one). Nobody's progress is copied. */
export async function copyDeck(deckId: string, courseId: string, now = new Date()): Promise<string> {
  const { user, deck } = await ownDeck(deckId, "cards:manage");
  await assertOpenCourse(user, courseId);
  const { decks, cards } = await getStore();
  const id = newId("dk");
  const source = await cards.find({ deckId }, { sort: { position: 1 } });
  await decks.insert(
    clean({
      id,
      courseId,
      title: deck.title,
      description: deck.description,
      status: "draft" as const,
      answerMode: deck.answerMode,
      newPerDay: deck.newPerDay,
      reviewsPerDay: deck.reviewsPerDay,
      cardCount: source.length,
      createdBy: user.id,
      createdAt: iso(now),
      updatedAt: iso(now),
    }),
  );
  if (source.length) {
    await cards.insert(...source.map((c) => clean({ id: newId("cd"), deckId: id, front: c.front, back: c.back, extra: c.extra, position: c.position, createdAt: iso(now), updatedAt: iso(now) })));
  }
  return id;
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                      */
/* -------------------------------------------------------------------------- */

export async function listCards(deckId: string): Promise<CardRecord[]> {
  await ownDeck(deckId, "cards:manage");
  const { cards } = await getStore();
  return cards.find({ deckId }, { sort: { position: 1 } });
}

export interface CardInput {
  front: string;
  back: string;
  extra?: string;
}

const trimCard = (c: CardInput): ParsedCard => ({
  front: c.front.trim(),
  back: c.back.trim(),
  ...(c.extra?.trim() ? { extra: c.extra.trim() } : {}),
});

const tooLong = (c: ParsedCard) => c.front.length > DECK_LIMITS.front || c.back.length > DECK_LIMITS.back || (c.extra?.length ?? 0) > DECK_LIMITS.extra;

async function syncCount(deckId: string, now: Date): Promise<void> {
  const { decks, cards } = await getStore();
  await decks.update({ id: deckId }, { $set: { cardCount: await cards.count({ deckId }), updatedAt: iso(now) } });
}

export interface AddOutcome {
  added: number;
  /** Cards that were already in the deck. */
  duplicates: number;
}

/** What a list of cards comes to once trimmed, cleaned and set against what the deck already holds. */
function plan(existing: ReadonlyArray<{ front: string; back: string }>, input: readonly ParsedCard[]) {
  const fresh = input.map(trimCard).filter((c) => c.front && c.back && !tooLong(c));
  const known = new Set(existing.map((c) => cardKey(c.front, c.back)));
  const wanted = fresh.filter((c) => {
    const key = cardKey(c.front, c.back);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
  return { fresh, wanted };
}

export interface CardsFit {
  /** Cards that are new to the deck. */
  add: number;
  /** Cards it already has. */
  duplicates: number;
  /** How many more cards the deck can take. */
  room: number;
}

/** What `addCards` would do with these cards, without doing it: the preview of an import. */
export async function checkCards(deckId: string, input: readonly ParsedCard[]): Promise<CardsFit> {
  await ownDeck(deckId, "cards:manage");
  const { cards } = await getStore();
  const existing = await cards.find({ deckId }, { fields: ["front", "back"] });
  const { fresh, wanted } = plan(existing, input);
  return { add: wanted.length, duplicates: fresh.length - wanted.length, room: Math.max(0, DECK_LIMITS.cardsPerDeck - existing.length) };
}

/** Adds cards at the end of the deck. A card the deck already has is left out; a deck over its limit takes nothing. */
export async function addCards(deckId: string, input: readonly ParsedCard[], now = new Date()): Promise<AddOutcome> {
  await ownDeck(deckId, "cards:manage");
  const { cards } = await getStore();
  const existing = await cards.find({ deckId }, { fields: ["id", "front", "back", "position"] });
  const { fresh, wanted } = plan(existing, input);
  if (!fresh.length) throw new CardsError("emptyImport");
  if (existing.length + wanted.length > DECK_LIMITS.cardsPerDeck) throw new CardsError("tooManyCards");

  if (wanted.length) {
    let position = existing.reduce((top, c) => Math.max(top, c.position), 0);
    await cards.insert(...wanted.map((c) => clean({ id: newId("cd"), deckId, front: c.front, back: c.back, extra: c.extra, position: ++position, createdAt: iso(now), updatedAt: iso(now) })));
    await syncCount(deckId, now);
  }
  return { added: wanted.length, duplicates: fresh.length - wanted.length };
}

export interface ImportOutcome extends AddOutcome {
  /** Lines that could not be read as a card. */
  issues: ImportIssue[];
  skipped: number;
}

/**
 * Cards pasted or uploaded as text, an Anki text export among them (see lib/cards/import.ts). Bringing cards in this way
 * is for senior teachers and admins; the whole text is refused when nothing in it is a card.
 */
export async function importCards(deckId: string, source: string, now = new Date()): Promise<ImportOutcome> {
  await ownDeck(deckId, "cards:import");
  const parsed = parseCards(source.slice(0, DECK_LIMITS.source));
  if (!parsed.cards.length) throw new CardsError("emptyImport");
  const outcome = await addCards(deckId, parsed.cards, now);
  return { ...outcome, issues: parsed.issues, skipped: parsed.skipped };
}

async function ownCard(deckId: string, cardId: string) {
  const owned = await ownDeck(deckId, "cards:manage");
  const { cards } = await getStore();
  const card = await cards.findOne({ id: cardId, deckId });
  if (!card) throw new NotFoundError();
  return { ...owned, card };
}

/** Fixing a typo does not reset what students remember: their progress belongs to the card, not to its text. */
export async function updateCard(deckId: string, cardId: string, input: CardInput, now = new Date()): Promise<void> {
  await ownCard(deckId, cardId);
  const c = trimCard(input);
  if (!c.front || !c.back || tooLong(c)) throw new CardsError("emptyImport");
  const { cards } = await getStore();
  await cards.update({ id: cardId }, patch({ front: c.front, back: c.back, extra: c.extra, updatedAt: iso(now) }));
  // The deck's version too: phones then fetch the edited card.
  await syncCount(deckId, now);
}

export async function deleteCard(deckId: string, cardId: string, now = new Date()): Promise<void> {
  await ownCard(deckId, cardId);
  const { cards, cardStates } = await getStore();
  await cardStates.remove({ cardId }, { many: true });
  await cards.remove({ id: cardId });
  await syncCount(deckId, now);
}
