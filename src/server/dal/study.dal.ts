import "server-only";
import { addDays } from "@/lib/date";
import { isCorrectAnswer } from "@/lib/srs/answer";
import { recentStudyDays, studyDay } from "@/lib/srs/day";
import type { LibraryDelta, LibraryRequest } from "@/lib/srs/library";
import { replayTimes } from "@/lib/srs/replay";
import { emptyMemory, isDue, previewIntervals, review } from "@/lib/srs/scheduler";
import { keepsStreak, streakOf, type DayTotals } from "@/lib/srs/streak";
import { sumCounts, tally, totalOf, type StateLite, type Tally } from "@/lib/srs/tally";
import {
  DECK_LIMITS,
  SRS,
  STATE,
  type AnswerMode,
  type CardMemory,
  type Counts,
  type NextState,
  type OfflineAnswer,
  type QueueCard,
  type QueueKind,
  type QueueResponse,
  type Rating,
  type ReviewResponse,
  type SyncResponse,
  type SyncResult,
  type SyncStatus,
  type TypedResponse,
} from "@/lib/srs/types";
import { assertPermission, type SessionUser } from "@/server/auth";
import { getStore, newId } from "@/server/db";
import type { CardRecord, CardStateRecord, DeckRecord, StudyDayRecord } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { CardsError, dayId, isDuplicateKey, iso, stateId } from "./cards.core";

/**
 * Studying. What a student sees and does with the cards, all decided here: the server schedules every card (FSRS),
 * counts what is left for today, checks typed answers, and keeps the day's totals the teacher reads.
 *
 * A student only ever reaches published decks of the courses they are on, and only through their own `studentId`.
 *
 * Studying has two ways in. Online, one answer at a time (`reviewCard`, `answerTyped`). From a device that keeps its own
 * copy of the cards and may have been offline, many at once (`syncAnswers`): each is replayed here, in the order it was
 * given and with the time it was given, through the same rules, so a card ends up exactly where it would have if the
 * student had been online.
 */

type Row = StateLite & { deckId: string };
type DeckView = DeckRecord & { courseTitle: string };

interface Snap {
  deck: DeckView;
  states: Row[];
  today?: StudyDayRecord;
  t: Tally;
}

/** Answers that were given slowly enough to have read the card: the only ones that count towards the daily goal. */
const attentive = (day?: Pick<StudyDayRecord, "learns" | "reviews" | "rushed">): number => (day ? Math.max(0, day.learns + day.reviews - day.rushed) : 0);

const seconds = (to: string | Date, from: Date) => Math.max(0, Math.round((+new Date(to) - +from) / 1000));

/* -------------------------------------------------------------------------- */
/* What the student can study, and what is left of it today                   */
/* -------------------------------------------------------------------------- */

/** Published decks of the student's courses, oldest first; one deck when `deckId` is given. */
async function myDecks(studentId: string, deckId?: string): Promise<DeckView[]> {
  const { enrollments, decks, courses } = await getStore();
  const courseIds = (await enrollments.find({ studentId }, { fields: ["courseId"] })).map((e) => e.courseId);
  if (!courseIds.length) return [];
  const list = await decks.find({ courseId: { $in: courseIds }, status: "published", ...(deckId ? { id: deckId } : {}) }, { sort: { createdAt: 1 } });
  if (!list.length) return [];
  const titles = new Map((await courses.find({ id: { $in: [...new Set(list.map((d) => d.courseId))] } }, { fields: ["id", "title"] })).map((c) => [c.id, c.title]));
  return list.map((d) => ({ ...d, courseTitle: titles.get(d.courseId) ?? "" }));
}

async function snapshot(studentId: string, decks: readonly DeckView[], at: Date): Promise<Snap[]> {
  if (!decks.length) return [];
  const { cardStates, studyDays } = await getStore();
  const ids = decks.map((d) => d.id);
  const [states, days] = await Promise.all([
    cardStates.find({ studentId, deckId: { $in: ids } }, { fields: ["cardId", "deckId", "state", "due", "scheduledDays"] }),
    studyDays.find({ studentId, day: studyDay(at), deckId: { $in: ids } }),
  ]);
  const byDeck = new Map<string, Row[]>();
  for (const s of states) {
    const list = byDeck.get(s.deckId);
    if (list) list.push(s);
    else byDeck.set(s.deckId, [s]);
  }
  const today = new Map(days.map((d) => [d.deckId, d]));
  return decks.map((deck) => {
    const rows = byDeck.get(deck.id) ?? [];
    return { deck, states: rows, today: today.get(deck.id), t: tally(deck, rows, today.get(deck.id), at) };
  });
}

/** Totals per study day, all decks together, and the streak they make. The window widens only while the streak reaches its edge. */
async function history(studentId: string, today: string) {
  const { studyDays } = await getStore();
  let byDay = new Map<string, DayTotals>();
  let streak = { days: 0, todayCounts: false };
  for (const window of [30, 120, SRS.dayKeepDays]) {
    const rows = await studyDays.find({ studentId, day: { $gte: addDays(today, 1 - window) } }, { fields: ["day", "learns", "reviews", "rushed", "cleared"] });
    byDay = new Map();
    for (const r of rows) {
      const total = byDay.get(r.day) ?? { answers: 0, cleared: false };
      total.answers += attentive(r);
      total.cleared ||= r.cleared;
      byDay.set(r.day, total);
    }
    streak = streakOf(byDay, today);
    if (streak.days < window - 1) break;
  }
  return { byDay, streak };
}

export interface StudyDeckRow {
  id: string;
  title: string;
  description?: string;
  courseTitle: string;
  mode: AnswerMode;
  cards: number;
  seen: number;
  mastered: number;
  left: Counts;
  /** When the next card comes due, for a deck with nothing left today. */
  nextDueAt?: string;
}

export interface StudyOverview {
  /** On at least one course; without it there is nothing to study yet. */
  enrolled: boolean;
  decks: StudyDeckRow[];
  left: Counts;
  /** Answers today that were not rushed. */
  answersToday: number;
  /** How many of them keep the streak alive. */
  goal: number;
  streak: { days: number; todayCounts: boolean };
  /** The last seven study days, oldest first. */
  week: Array<{ day: string; answers: number; kept: boolean }>;
  mastered: number;
  cards: number;
}

export async function getStudyOverview(at = new Date()): Promise<StudyOverview> {
  const user = await assertPermission("cards:study");
  const today = studyDay(at);
  const decks = await myDecks(user.id);
  const [snaps, past] = await Promise.all([snapshot(user.id, decks, at), history(user.id, today)]);
  const { enrollments } = await getStore();
  const enrolled = decks.length > 0 || (await enrollments.count({ studentId: user.id })) > 0;

  return {
    enrolled,
    decks: snaps.map(({ deck, states, t }) => ({
      id: deck.id,
      title: deck.title,
      ...(deck.description ? { description: deck.description } : {}),
      courseTitle: deck.courseTitle,
      mode: deck.answerMode,
      cards: deck.cardCount,
      seen: t.seen,
      mastered: t.mastered,
      left: t.left,
      ...nextDue(states, at),
    })),
    left: sumCounts(snaps.map((s) => s.t.left)),
    answersToday: past.byDay.get(today)?.answers ?? 0,
    goal: SRS.streakMinAnswers,
    streak: past.streak,
    week: recentStudyDays(7, at).map((day) => ({ day, answers: past.byDay.get(day)?.answers ?? 0, kept: keepsStreak(past.byDay.get(day)) })),
    mastered: snaps.reduce((n, s) => n + s.t.mastered, 0),
    cards: snaps.reduce((n, s) => n + s.deck.cardCount, 0),
  };
}

function nextDue(states: readonly Row[], at: Date): { nextDueAt?: string } {
  let soonest: string | undefined;
  for (const s of states) if (!isDue(s, at) && (!soonest || s.due < soonest)) soonest = s.due;
  return soonest ? { nextDueAt: soonest } : {};
}

/* -------------------------------------------------------------------------- */
/* The queue                                                                  */
/* -------------------------------------------------------------------------- */

const MAX_EXCLUDED = SRS.prefetch * 2;

/** What FSRS remembers about a card, without the bookkeeping of the record it is stored in. */
const memoryOf = (m: CardMemory): CardMemory => ({
  state: m.state,
  due: m.due,
  stability: m.stability,
  difficulty: m.difficulty,
  scheduledDays: m.scheduledDays,
  learningSteps: m.learningSteps,
  reps: m.reps,
  lapses: m.lapses,
  ...(m.lastReview ? { lastReview: m.lastReview } : {}),
});

const duration = (ms: number): number => (Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0);

/**
 * The next cards to study: first cards on a learning step (the longest overdue first), then cards due for repetition,
 * then new cards in the order the teacher wrote them. `exclude` lists the cards the browser already holds, so a card
 * is never sent twice, and the daily limits count what it holds. `limit` is how many to send: a few at a time while
 * the student is online, a whole day's work when the device is going to keep it for working without a connection.
 */
export async function loadQueue(input: { deckId?: string; exclude?: readonly string[]; limit?: number } = {}, at = new Date()): Promise<QueueResponse> {
  const user = await assertPermission("cards:study");
  const decks = await myDecks(user.id, input.deckId);
  if (input.deckId && !decks.length) throw new NotFoundError();
  const snaps = await snapshot(user.id, decks, at);
  const skip = new Set((input.exclude ?? []).slice(0, MAX_EXCLUDED));
  const limit = Math.min(SRS.prefetch, Math.max(1, Number.isFinite(input.limit) ? Math.floor(input.limit as number) : SRS.batch));
  const { cards, cardStates } = await getStore();

  interface Pick {
    snap: Snap;
    cardId: string;
    kind: QueueKind;
    due?: string;
  }
  const picks: Pick[] = [];
  const room = () => limit - picks.length;

  const learning = snaps.flatMap((snap) => snap.t.learning.filter((s) => !skip.has(s.cardId)).map((s) => ({ snap, s })));
  learning.sort((a, b) => (a.s.due < b.s.due ? -1 : a.s.due > b.s.due ? 1 : 0));
  for (const { snap, s } of learning) if (room() > 0) picks.push({ snap, cardId: s.cardId, kind: "learning", due: s.due });

  for (const snap of snaps) for (const s of snap.t.reviews) if (room() > 0 && !skip.has(s.cardId)) picks.push({ snap, cardId: s.cardId, kind: "review" });

  for (const snap of snaps) {
    if (room() <= 0) break;
    if (!snap.t.newLeft) continue;
    const met = new Set(snap.states.map((s) => s.cardId));
    const order = await cards.find({ deckId: snap.deck.id }, { sort: { position: 1 }, fields: ["id"] });
    const unmet = order.map((c) => c.id).filter((id) => !met.has(id));
    const held = unmet.filter((id) => skip.has(id)).length;
    const take = Math.max(0, Math.min(snap.t.newLeft - held, room()));
    for (const id of unmet.filter((id) => !skip.has(id)).slice(0, take)) picks.push({ snap, cardId: id, kind: "new" });
  }

  const remaining = sumCounts(snaps.map((s) => s.t.left));
  const answeredToday = snaps.reduce((n, s) => n + attentive(s.today), 0);
  const whose = { uid: user.id, serverNow: +at };
  if (!picks.length) return { cards: [], remaining, answeredToday, ...whose };

  const ids = picks.map((p) => p.cardId);
  const [content, memory] = await Promise.all([cards.find({ id: { $in: ids } }), cardStates.find({ studentId: user.id, cardId: { $in: ids } })]);
  const text = new Map(content.map((c) => [c.id, c]));
  const known = new Map(memory.map((m) => [m.cardId, m]));
  const fresh = previewIntervals(emptyMemory(at), at);

  const queue: QueueCard[] = [];
  for (const p of picks) {
    const card = text.get(p.cardId);
    if (!card) continue;
    const mine = known.get(p.cardId);
    const { deck } = p.snap;
    queue.push({
      cardId: card.id,
      deckId: deck.id,
      deckTitle: deck.title,
      mode: deck.answerMode,
      kind: p.kind,
      front: card.front,
      // In a typed deck the answer stays here until the student has typed theirs.
      ...(deck.answerMode === "type" ? {} : { back: card.back, ...(card.extra ? { extra: card.extra } : {}) }),
      dueIn: p.kind === "learning" && p.due ? seconds(p.due, at) : 0,
      intervals: mine ? previewIntervals(mine, at) : fresh,
      // What a device needs to schedule the card without asking: in a typed deck the server is the judge, so nothing.
      ...(mine && deck.answerMode === "flip" ? { memory: memoryOf(mine) } : {}),
    });
  }
  return { cards: queue, remaining, answeredToday, ...whose };
}

/* -------------------------------------------------------------------------- */
/* The whole library, for a device that works offline for days                */
/* -------------------------------------------------------------------------- */

/** An answer being written while the library is read is sent again next time. */
const CURSOR_OVERLAP_MS = 30_000;

/**
 * The student's "flip" decks for a device that cuts each day's queue by itself (lib/srs/library.ts). Only what the
 * device lacks is read and sent: nothing of an unchanged deck but its counts, and the memory of cards answered since
 * the last time. "type" decks stay out: their answers never leave the server before the student has tried.
 */
export async function getStudyLibrary(ask: LibraryRequest = {}, at = new Date()): Promise<LibraryDelta> {
  const user = await assertPermission("cards:study");
  const decks = (await myDecks(user.id)).filter((d) => d.answerMode === "flip");
  const library: LibraryDelta = { uid: user.id, serverNow: +at, day: studyDay(at), cursor: iso(new Date(+at - CURSOR_OVERLAP_MS)), decks: [] };
  if (!decks.length) return library;

  const since = ask.since && !Number.isNaN(Date.parse(ask.since)) ? iso(new Date(ask.since)) : undefined;
  const held = (deck: DeckView) => (since ? ask.have?.[deck.id] : undefined);
  const ids = (list: DeckView[]) => list.map((d) => d.id);
  const lacked = ids(decks.filter((d) => held(d) === undefined));
  const known = ids(decks.filter((d) => held(d) !== undefined));
  const changed = ids(decks.filter((d) => held(d) !== d.updatedAt));

  const { cards, cardStates, studyDays } = await getStore();
  const [content, all, recent, days] = await Promise.all([
    changed.length ? cards.find({ deckId: { $in: changed } }, { sort: { position: 1 }, fields: ["id", "deckId", "front", "back", "extra", "updatedAt"] }) : [],
    lacked.length ? cardStates.find({ studentId: user.id, deckId: { $in: lacked } }) : [],
    known.length ? cardStates.find({ studentId: user.id, deckId: { $in: known }, changedAt: { $gte: since } }) : [],
    studyDays.find({ studentId: user.id, day: studyDay(at), deckId: { $in: ids(decks) } }),
  ]);
  const memory = [...all, ...recent];

  library.decks = decks.map((deck) => {
    const today = days.find((d) => d.deckId === deck.id);
    const mine = content.filter((c) => c.deckId === deck.id);
    const fresh = held(deck) === undefined;
    return {
      id: deck.id,
      title: deck.title,
      version: deck.updatedAt,
      newPerDay: deck.newPerDay,
      reviewsPerDay: deck.reviewsPerDay,
      today: { newCards: today?.newCards ?? 0, reviews: today?.reviews ?? 0, answered: attentive(today) },
      ...(changed.includes(deck.id) ? { order: mine.map((c) => c.id) } : {}),
      cards: mine.filter((c) => fresh || c.updatedAt >= since!).map((c) => ({ id: c.id, front: c.front, back: c.back, ...(c.extra ? { extra: c.extra } : {}) })),
      states: Object.fromEntries(memory.filter((m) => m.deckId === deck.id).map((m) => [m.cardId, memoryOf(m)])),
    };
  });
  return library;
}

/* -------------------------------------------------------------------------- */
/* Answers                                                                    */
/* -------------------------------------------------------------------------- */

export interface AnswerInput {
  cardId: string;
  /** How long the card was on screen, in ms. */
  durationMs: number;
  /** One key per answer, made by the browser: an answer sent twice on a bad connection is counted once. */
  key: string;
  /** The browser thinks this was the last card of the queue; the server checks. */
  last?: boolean;
  /** The deck being studied, when it is not "everything", so `remaining` is about the same cards the browser holds. */
  deckId?: string;
}

async function target(studentId: string, cardId: string): Promise<{ deck: DeckRecord; card: CardRecord }> {
  const { cards, decks, enrollments } = await getStore();
  const card = await cards.findOne({ id: cardId });
  if (!card) throw new NotFoundError();
  const deck = await decks.findOne({ id: card.deckId });
  if (!deck || deck.status !== "published") throw new NotFoundError();
  if (!(await enrollments.count({ studentId, courseId: deck.courseId }))) throw new ForbiddenError();
  return { deck, card };
}

async function newLimitReached(studentId: string, deck: DeckRecord, at: Date): Promise<boolean> {
  const { studyDays } = await getStore();
  const today = await studyDays.findOne({ id: dayId(studentId, deck.id, studyDay(at)) }, { fields: ["newCards"] });
  return (today?.newCards ?? 0) >= deck.newPerDay;
}

/** Adds one answer to the student's totals for the day, creating the day's record with the first answer. */
async function bumpDay(studentId: string, deck: DeckRecord, at: Date, kind: "new" | "learn" | "review", rating: Rating, durationMs: number): Promise<void> {
  const { studyDays } = await getStore();
  const id = dayId(studentId, deck.id, studyDay(at));
  const inc = {
    newCards: kind === "new" ? 1 : 0,
    learns: kind === "review" ? 0 : 1,
    reviews: kind === "review" ? 1 : 0,
    again: rating === 1 ? 1 : 0,
    rushed: durationMs < SRS.rushedMs ? 1 : 0,
    ms: Math.min(durationMs, SRS.maxCardMs),
  };
  const set = { lastAt: iso(at) };
  if (await studyDays.update({ id }, { $inc: inc, $set: set })) return;
  try {
    await studyDays.insert({
      id,
      studentId,
      deckId: deck.id,
      courseId: deck.courseId,
      day: studyDay(at),
      ...inc,
      cleared: false,
      firstAt: iso(at),
      lastAt: iso(at),
      expireAt: new Date(+at + SRS.dayKeepDays * 86_400_000),
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    // Another answer created the day's record a moment ago.
    await studyDays.update({ id }, { $inc: inc, $set: set });
  }
}

interface Written {
  applied: boolean;
  memory: CardMemory;
  /** Why an answer that was not counted was not counted. */
  reason?: Exclude<SyncStatus, "applied" | "gone">;
}

/**
 * Schedules the card after the answer. Exactly one answer wins per card state: the write is conditional on the number
 * of repeats the state had when it was read, so two answers at once (two tabs, a double tap) cannot both count, and an
 * answer that is sent again changes nothing.
 */
async function write(studentId: string, deck: DeckRecord, card: CardRecord, rating: Rating, durationMs: number, key: string, at: Date): Promise<Written> {
  const { cardStates, reviewLogs } = await getStore();
  const id = stateId(studentId, card.id);
  const existing = (await cardStates.findOne({ id })) as CardStateRecord | null;
  if (existing?.lastKey === key) return { applied: false, memory: existing, reason: "duplicate" };
  // An answer older than the card's last one was given before it (another device got there first): it cannot be put back in order.
  if (existing?.lastReview && +at < Date.parse(existing.lastReview)) return { applied: false, memory: existing, reason: "stale" };
  // A card that is not up today (it was answered on another device, or the request was made by hand) changes nothing.
  if (existing && !isDue(existing, at)) return { applied: false, memory: existing, reason: "notDue" };
  if (!existing && (await newLimitReached(studentId, deck, at))) return { applied: false, memory: emptyMemory(at), reason: "limit" };

  const before: CardMemory = existing ?? emptyMemory(at);
  const after = review(before, rating, at);
  const lost = async (): Promise<Written> => {
    // Somebody else answered the card between the read and the write: the same answer sent twice, or another one.
    const now = (await cardStates.findOne({ id })) as CardStateRecord | null;
    return { applied: false, memory: now ?? before, reason: now?.lastKey === key ? "duplicate" : "stale" };
  };

  if (existing) {
    if (!(await cardStates.update({ id, reps: existing.reps }, { $set: { ...after, lastKey: key, changedAt: iso(new Date()) } }))) return lost();
  } else {
    try {
      await cardStates.insert({ id, studentId, cardId: card.id, deckId: deck.id, courseId: deck.courseId, firstSeenAt: iso(at), ...after, lastKey: key, changedAt: iso(new Date()) });
    } catch (error) {
      if (isDuplicateKey(error)) return lost();
      throw error;
    }
  }

  await reviewLogs.insert({
    id: newId("rl"),
    studentId,
    cardId: card.id,
    deckId: deck.id,
    courseId: deck.courseId,
    rating,
    state: before.state,
    durationMs,
    at: iso(at),
    expireAt: new Date(+at + SRS.logKeepDays * 86_400_000),
  });
  await bumpDay(studentId, deck, at, !existing ? "new" : before.state === STATE.review ? "review" : "learn", rating, durationMs);
  return { applied: true, memory: after };
}

/**
 * The browser says the queue is empty. Believe it only as far as the data does: the day counts as cleared when nothing
 * at all is left in any deck. Returns what it looked at, so the caller can tell the browser what is left.
 */
async function closeDay(user: SessionUser, deck: DeckRecord, at: Date): Promise<Snap[]> {
  const snaps = await snapshot(user.id, await myDecks(user.id), at);
  if (totalOf(sumCounts(snaps.map((s) => s.t.left))) === 0) {
    const { studyDays } = await getStore();
    await studyDays.update({ id: dayId(user.id, deck.id, studyDay(at)) }, { $set: { cleared: true } });
  }
  return snaps;
}

async function answer(user: SessionUser, deck: DeckRecord, card: CardRecord, rating: Rating, input: AnswerInput, at: Date): Promise<ReviewResponse> {
  const written = await write(user.id, deck, card, rating, duration(input.durationMs), input.key, at);
  const next: NextState = { dueIn: seconds(written.memory.due, at), intervals: previewIntervals(written.memory, at) };
  if (!input.last) return { applied: written.applied, next };

  // What is left (if anything) goes back, so the browser can carry on instead of showing the finish screen.
  const snaps = await closeDay(user, deck, at);
  const scope = input.deckId ? snaps.filter((s) => s.deck.id === input.deckId) : snaps;
  return { applied: written.applied, next, remaining: sumCounts(scope.map((s) => s.t.left)) };
}

/** A rating from the student, in a deck where they turn the card over and judge themselves. */
export async function reviewCard(input: AnswerInput & { rating: Rating }, at = new Date()): Promise<ReviewResponse> {
  const user = await assertPermission("cards:study");
  const { deck, card } = await target(user.id, input.cardId);
  // In a typed deck the server is the judge: a rating from the student would be an answer without the work.
  if (deck.answerMode !== "flip") throw new CardsError("wrongMode");
  return answer(user, deck, card, input.rating, input, at);
}

/** What the student typed. Checked here; right is "Good", wrong is "Again". */
export async function answerTyped(input: AnswerInput & { text: string }, at = new Date()): Promise<TypedResponse> {
  const user = await assertPermission("cards:study");
  const { deck, card } = await target(user.id, input.cardId);
  if (deck.answerMode !== "type") throw new CardsError("wrongMode");
  const correct = isCorrectAnswer(input.text.slice(0, DECK_LIMITS.typed), card.back);
  const done = await answer(user, deck, card, correct ? 3 : 1, input, at);
  return { ...done, correct, expected: card.back, ...(card.extra ? { extra: card.extra } : {}) };
}

/* -------------------------------------------------------------------------- */
/* Answers given on the student's device                                      */
/* -------------------------------------------------------------------------- */

/**
 * Answers a device kept while it had no connection (or kept for a moment before sending, which is the same thing).
 * Every one is replayed through the rules of an online answer, in the order given and as of the time it was given, so
 * the result is the schedule the device worked out for itself, and the daily totals land on the day the student studied.
 * What the server cannot accept is refused for good, and each answer says what became of it; none is ever refused
 * because the same list was sent before.
 *
 * `uid` says whose answers these are. A school computer may hold the work of several students, and an answer is only
 * ever counted for the student who gave it, so a list that belongs to somebody else is sent back untouched.
 */
export async function syncAnswers(input: { uid: string; answers: readonly OfflineAnswer[] }, now = new Date()): Promise<SyncResponse> {
  const user = await assertPermission("cards:study");
  if (input.uid !== user.id) throw new CardsError("wrongUser");

  const given = input.answers.slice(0, SRS.syncMax);
  const { cards, decks, enrollments } = await getStore();
  const found = given.length ? await cards.find({ id: { $in: [...new Set(given.map((a) => a.cardId))] } }) : [];
  const published = found.length ? await decks.find({ id: { $in: [...new Set(found.map((c) => c.deckId))] }, status: "published" }) : [];
  const joined = published.length ? await enrollments.find({ studentId: user.id, courseId: { $in: [...new Set(published.map((d) => d.courseId))] } }, { fields: ["courseId"] }) : [];
  const cardOf = new Map(found.map((c) => [c.id, c]));
  const deckOf = new Map(published.map((d) => [d.id, d]));
  const courses = new Set(joined.map((e) => e.courseId));

  const times = replayTimes(given.map((a) => a.at), +now).map((t) => new Date(t));
  // Of the answers that say "the queue is empty", only the last of each study day is worth checking.
  const closing = new Map<string, number>();
  given.forEach((a, i) => {
    const at = times[i];
    if (a.last && at) closing.set(studyDay(at), i);
  });

  const results: SyncResult[] = [];
  for (const [i, a] of given.entries()) {
    const at = times[i] ?? now;
    const card = cardOf.get(a.cardId);
    const deck = card && deckOf.get(card.deckId);
    // A typed card is judged by the server, so it cannot have been answered without it.
    if (!card || !deck || deck.answerMode !== "flip" || !courses.has(deck.courseId)) {
      results.push({ key: a.key, status: "gone" });
      continue;
    }
    const written = await write(user.id, deck, card, a.rating, duration(a.durationMs), a.key, at);
    results.push({ key: a.key, status: written.applied ? "applied" : (written.reason ?? "stale") });
    if (written.applied && closing.get(studyDay(at)) === i) await closeDay(user, deck, at);
  }

  const response: SyncResponse = { results, serverNow: +now };
  if (given.some((a) => a.last)) {
    const snaps = await snapshot(user.id, await myDecks(user.id), now);
    response.remaining = sumCounts(snaps.map((s) => s.t.left));
    response.answeredToday = snaps.reduce((n, s) => n + attentive(s.today), 0);
  }
  return response;
}
