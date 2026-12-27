import "server-only";
import { addDays, zonedToInstant } from "@/lib/date";
import { studyDay } from "@/lib/srs/day";
import { keepsStreak, streakOf, type DayTotals } from "@/lib/srs/streak";
import { tally, todayStatus, totalOf, type StateLite, type TodayStatus } from "@/lib/srs/tally";
import { SRS, type AnswerMode } from "@/lib/srs/types";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import type { DeckRecord, DeckStatus, StudyDayRecord } from "@/server/db/schema";
import { notifyUsers } from "@/server/notify";
import { assertCourse, iso, ownDeck } from "./cards.core";

/**
 * What the teacher or the mentor sees: who studied today, who did not, how long the streak is, how well the cards
 * are known, and whether the answers look like work. Built from the same counts the students' own screens use
 * (lib/srs/tally.ts), so "done today" means the same thing to both sides.
 */

/** How many study days the board looks back at; a longer streak shows as "60+". */
const BOARD_DAYS = 60;
const MONTH = 30;

export interface ProgressRow {
  studentId: string;
  name: string;
  email: string;
  hue: number;
  status: TodayStatus;
  /** Answers today, hurried ones included. */
  answersToday: number;
  /** Cards still waiting today. */
  left: number;
  streak: number;
  /** The streak reaches the oldest day looked at, so it may be longer than shown. */
  streakCapped: boolean;
  /** The last seven study days, oldest first. */
  week: Array<{ answers: number; kept: boolean }>;
  lastStudiedDay?: string;
  seen: number;
  mastered: number;
  cards: number;
  /** Share of answers over the last 30 days that were not "Again" or a wrong typed answer, in percent. */
  accuracy: number | null;
  /** Share of answers over the last 30 days that were given too fast to have read the card, in percent. */
  rushed: number | null;
  /** Minutes spent over the last 7 days. */
  minutes: number;
}

export interface ProgressSummary {
  students: number;
  done: number;
  started: number;
  idle: number;
  none: number;
}

type Row = StateLite & { studentId: string; deckId: string };
type DeckLike = Pick<DeckRecord, "id" | "status" | "newPerDay" | "reviewsPerDay" | "cardCount">;

const answersOf = (d: Pick<StudyDayRecord, "learns" | "reviews">) => d.learns + d.reviews;
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/**
 * One row per student on the course, for the given decks. A deck that is not published has no work due today.
 *
 * Two things are counted differently on purpose. The streak and the week strip are about the student's habit, so they
 * read careful practice on any deck of the course, not only the decks on the board: a student who studies another
 * deck today has not stopped studying. Everything else (today, accuracy, hurried answers, minutes, last day) is about
 * the decks the board is for.
 */
async function buildRows(courseId: string, decks: readonly DeckLike[], at: Date): Promise<ProgressRow[]> {
  const { enrollments, users, cardStates, studyDays } = await getStore();
  const enrolled = await enrollments.find({ courseId }, { fields: ["studentId"] });
  if (!enrolled.length) return [];
  const today = studyDay(at);
  const deckIds = decks.map((d) => d.id);
  const onBoard = new Set(deckIds);

  const [people, states, days] = await Promise.all([
    users.find({ id: { $in: [...new Set(enrolled.map((e) => e.studentId))] } }, { fields: ["id", "name", "email", "hue", "status"] }),
    deckIds.length ? cardStates.find({ courseId, deckId: { $in: deckIds } }, { fields: ["studentId", "deckId", "cardId", "state", "due", "scheduledDays"] }) : [],
    deckIds.length ? studyDays.find({ courseId, day: { $gte: addDays(today, 1 - BOARD_DAYS) } }) : [],
  ]);

  const statesOf = new Map<string, Map<string, Row[]>>();
  for (const s of states as Row[]) {
    const byDeck = statesOf.get(s.studentId) ?? new Map<string, Row[]>();
    const list = byDeck.get(s.deckId);
    if (list) list.push(s);
    else byDeck.set(s.deckId, [s]);
    statesOf.set(s.studentId, byDeck);
  }
  const daysOf = new Map<string, StudyDayRecord[]>();
  for (const d of days) {
    const list = daysOf.get(d.studentId);
    if (list) list.push(d);
    else daysOf.set(d.studentId, [d]);
  }

  const monthFrom = addDays(today, 1 - MONTH);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  const rows = people
    .filter((p) => p.status === "active")
    .map((p): ProgressRow => {
      const mine = daysOf.get(p.id) ?? [];
      const todays = new Map(mine.filter((d) => d.day === today).map((d) => [d.deckId, d]));

      let left = 0;
      let seen = 0;
      let mastered = 0;
      let cards = 0;
      for (const deck of decks) {
        const t = tally(deck, statesOf.get(p.id)?.get(deck.id) ?? [], todays.get(deck.id), at);
        seen += t.seen;
        mastered += t.mastered;
        cards += deck.cardCount;
        if (deck.status === "published") left += totalOf(t.left);
      }

      const byDay = new Map<string, DayTotals>();
      let answersToday = 0;
      let again = 0;
      let answers30 = 0;
      let rushed30 = 0;
      let ms7 = 0;
      let last: string | undefined;
      for (const d of mine) {
        const all = answersOf(d);
        const total = byDay.get(d.day) ?? { answers: 0, cleared: false };
        total.answers += Math.max(0, all - d.rushed);
        total.cleared ||= d.cleared;
        byDay.set(d.day, total);
        if (!onBoard.has(d.deckId)) continue;
        if (d.day === today) answersToday += all;
        if (d.day >= monthFrom) {
          again += d.again;
          answers30 += all;
          rushed30 += d.rushed;
        }
        if (d.day >= weekDays[0]!) ms7 += d.ms;
        if (all > 0 && (!last || d.day > last)) last = d.day;
      }
      const streak = streakOf(byDay, today);

      return {
        studentId: p.id,
        name: p.name,
        email: p.email,
        hue: p.hue,
        status: todayStatus(left, answersToday),
        answersToday,
        left,
        streak: streak.days,
        streakCapped: streak.days >= BOARD_DAYS - 1,
        week: weekDays.map((day) => ({ answers: byDay.get(day)?.answers ?? 0, kept: keepsStreak(byDay.get(day)) })),
        ...(last ? { lastStudiedDay: last } : {}),
        seen,
        mastered,
        cards,
        accuracy: percent(answers30 - again, answers30),
        rushed: percent(rushed30, answers30),
        minutes: Math.round(ms7 / 60_000),
      };
    });

  // Those who need a nudge first: nobody started, then the unfinished, then the finished, then those with nothing to do.
  const rank: Record<TodayStatus, number> = { idle: 0, started: 1, done: 2, none: 3 };
  return rows.sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name));
}

function summarize(rows: readonly ProgressRow[]): ProgressSummary {
  const summary: ProgressSummary = { students: rows.length, done: 0, started: 0, idle: 0, none: 0 };
  for (const r of rows) summary[r.status]++;
  return summary;
}

/* -------------------------------------------------------------------------- */
/* The class                                                                  */
/* -------------------------------------------------------------------------- */

export interface ClassBoard {
  course: { id: string; title: string };
  decks: Array<{ id: string; title: string; cards: number; mode: AnswerMode }>;
  summary: ProgressSummary;
  rows: ProgressRow[];
}

/** Everybody on a course against all its published decks. */
export async function getClassBoard(courseId: string, at = new Date()): Promise<ClassBoard> {
  const user = await assertPermission("cards:progress");
  const course = await assertCourse(user, courseId);
  const { decks } = await getStore();
  const published = await decks.find({ courseId, status: "published" }, { sort: { createdAt: 1 } });
  const rows = published.length ? await buildRows(courseId, published, at) : [];
  return {
    course,
    decks: published.map((d) => ({ id: d.id, title: d.title, cards: d.cardCount, mode: d.answerMode })),
    summary: summarize(rows),
    rows,
  };
}

/* -------------------------------------------------------------------------- */
/* One deck                                                                   */
/* -------------------------------------------------------------------------- */

export interface HardCard {
  cardId: string;
  front: string;
  back: string;
  /** Times students forgot it, all students together. */
  lapses: number;
  /** How many students forgot it at least once. */
  students: number;
}

export interface DeckProgress {
  deck: { id: string; title: string; status: DeckStatus; mode: AnswerMode; cards: number; courseId: string; courseTitle: string };
  summary: ProgressSummary;
  rows: ProgressRow[];
  hardest: HardCard[];
}

const HARDEST = 8;

export async function getDeckProgress(deckId: string, at = new Date()): Promise<DeckProgress> {
  const { deck, course } = await ownDeck(deckId, "cards:progress");
  const { cardStates, cards } = await getStore();
  const [rows, lapsed] = await Promise.all([buildRows(deck.courseId, [deck], at), cardStates.find({ deckId, lapses: { $gt: 0 } }, { fields: ["cardId", "studentId", "lapses"] })]);

  const perCard = new Map<string, { lapses: number; students: number }>();
  for (const s of lapsed) {
    const c = perCard.get(s.cardId) ?? { lapses: 0, students: 0 };
    c.lapses += s.lapses;
    c.students += 1;
    perCard.set(s.cardId, c);
  }
  const top = [...perCard.entries()].sort((a, b) => b[1].lapses - a[1].lapses || b[1].students - a[1].students).slice(0, HARDEST);
  const text = top.length ? new Map((await cards.find({ id: { $in: top.map(([id]) => id) } }, { fields: ["id", "front", "back"] })).map((c) => [c.id, c])) : new Map();
  const hardest = top.flatMap(([cardId, c]) => {
    const card = text.get(cardId);
    return card ? [{ cardId, front: card.front, back: card.back, ...c }] : [];
  });

  return {
    deck: { id: deck.id, title: deck.title, status: deck.status, mode: deck.answerMode, cards: deck.cardCount, courseId: course.id, courseTitle: course.title },
    summary: summarize(rows),
    rows,
    hardest,
  };
}

/* -------------------------------------------------------------------------- */
/* Nudging                                                                    */
/* -------------------------------------------------------------------------- */

export interface RemindOutcome {
  sent: number;
  /** Already reminded today. */
  skipped: number;
}

/**
 * The two wordings of a card reminder. The teacher's button and the daily job (server/cards-reminders.ts) share one
 * rule, once per study day for each student whichever of them got there first, so both look for both.
 */
export const CARD_REMINDERS = ["cards-remind", "cards-streak"] as const;

/** Who was sent a card reminder since this study day began, out of `studentIds`. */
export async function remindedToday(studentIds: readonly string[], at: Date): Promise<Set<string>> {
  if (!studentIds.length) return new Set();
  const { notifications } = await getStore();
  const dayStart = iso(zonedToInstant(studyDay(at), SRS.rolloverHour, 0));
  const found = await notifications.find({ kind: { $in: [...CARD_REMINDERS] }, userId: { $in: [...studentIds] }, createdAt: { $gte: dayStart } }, { fields: ["userId"] });
  return new Set(found.map((n) => n.userId));
}

/**
 * How many cards are waiting today for each student, over all the courses they are on: the same number their own
 * screen adds up to, and the one the reminder names. Students with nothing left are not in the map.
 *
 * For the reminder job only. It checks nobody's permission, so it must never be reachable from a request.
 */
export async function studentsWithCardsWaiting(at = new Date()): Promise<Map<string, number>> {
  const { decks } = await getStore();
  const published = await decks.find({ status: "published" });
  const byCourse = new Map<string, DeckRecord[]>();
  for (const d of published) {
    const list = byCourse.get(d.courseId);
    if (list) list.push(d);
    else byCourse.set(d.courseId, [d]);
  }

  const waiting = new Map<string, number>();
  for (const [courseId, list] of byCourse) {
    for (const row of await buildRows(courseId, list, at)) {
      if (row.left > 0) waiting.set(row.studentId, (waiting.get(row.studentId) ?? 0) + row.left);
    }
  }
  return waiting;
}

/**
 * Sends a reminder to every student who has cards waiting today and has not finished them, once per study day each,
 * so the button can be pressed again by a colleague without pestering anybody.
 */
export async function remindStudents(courseId: string, at = new Date()): Promise<RemindOutcome> {
  const user = await assertPermission("cards:progress");
  await assertCourse(user, courseId);
  const { decks } = await getStore();
  const published = await decks.find({ courseId, status: "published" });
  if (!published.length) return { sent: 0, skipped: 0 };

  const waiting = (await buildRows(courseId, published, at)).filter((r) => r.left > 0);
  if (!waiting.length) return { sent: 0, skipped: 0 };

  const already = await remindedToday(waiting.map((r) => r.studentId), at);
  const todo = waiting.filter((r) => !already.has(r.studentId));
  for (const r of todo) notifyUsers([r.studentId], { kind: "cards-remind", params: { count: String(r.left) }, url: "/dashboard/cards" });
  return { sent: todo.length, skipped: waiting.length - todo.length };
}
