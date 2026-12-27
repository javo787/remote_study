import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCards } from "@/lib/cards/import";
import { emptyMemory, review } from "@/lib/srs/scheduler";
import { totalOf } from "@/lib/srs/tally";
import { SRS, type OfflineAnswer, type Rating } from "@/lib/srs/types";
import type { Role } from "@/types";

// Who is "signed in" for the next call.
let current: { id: string; role: Role; name: string; email: string; hue: number };

vi.mock("@/server/auth", () => ({
  getCurrentUser: async () => current,
  assertPermission: async (permission: string) => {
    const { can } = await import("@/lib/rbac");
    const { ForbiddenError } = await import("@/server/errors");
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
}));

// The real thing stores a notification a moment later; here it is stored at once, dated by the test's own clock.
const notifyUsers = vi.hoisted(() => vi.fn());
vi.mock("@/server/notify", () => ({ notifyUsers }));

import { sendCardReminders } from "@/server/cards-reminders";
import { getStore, type Store } from "@/server/db";
import { getMongoClient } from "@/server/db/connect";
import { openMemoryStore } from "@/server/db/memory";
import { openMongoStore } from "@/server/db/mongo";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { CardsError } from "./cards.core";
import * as decks from "./decks.dal";
import * as progress from "./progress.dal";
import * as study from "./study.dal";

const MIN = 60_000;
const DAY = 86_400_000;
/** 14:00 in Dushanbe, on the study day 2026-03-02. */
const AT = new Date("2026-03-02T09:00:00Z");
const DAY1 = "2026-03-02";
const later = (ms: number, from = AT) => new Date(+from + ms);

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const teacher = () => as("teacher", "teacher");
const mentor = () => as("mentor", "mentor");
const student = (id = "s1") => as(id, "student");

let counter = 0;
const key = () => `key-${++counter}`;
let clock = AT;
const stored: Array<Promise<void>> = [];
const flush = async () => void (await Promise.all(stored.splice(0)));

// `npm run test:mongo` runs the same rules against a real server, in a throwaway database that is removed afterwards.
const MONGO = process.env.TEST_MONGODB_URI;
const SCRATCH = `anvil_test_${Date.now().toString(36)}`;
let mongo: Store | undefined;

async function emptyStore(): Promise<Store> {
  if (!MONGO) return openMemoryStore();
  process.env.MONGODB_DB = SCRATCH;
  mongo ??= await openMongoStore(MONGO);
  await Promise.all(Object.values(mongo).map((col) => col.remove({}, { many: true })));
  return mongo;
}

afterAll(async () => {
  if (!MONGO) return;
  const client = await getMongoClient(MONGO);
  const db = client.db(SCRATCH);
  await db.dropDatabase().catch(async () => {
    for (const c of await db.collections()) await c.drop();
  });
  await client.close();
});

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(await emptyStore());
  const store = await getStore();
  const joined = AT.toISOString();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 0 } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "teacher2", status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["teacher", "teacher"], ["teacher2", "teacher"], ["senior", "senior"], ["senior2", "senior"], ["mentor", "mentor"], ["admin", "admin"], ["s1", "student"], ["s2", "student"], ["s3", "student"], ["s4", "student"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: joined, hue: 0 });
  }
  await store.users.update({ id: "teacher2" }, { $set: { leadId: "senior" } });
  for (const [id, courseId, studentId] of [["e1", "c1", "s1"], ["e2", "c1", "s2"], ["e3", "c2", "s3"]] as const) {
    await store.enrollments.insert({ id, courseId, studentId, lessonsDone: 0, enrolledAt: joined });
  }

  clock = AT;
  stored.length = 0;
  notifyUsers.mockReset();
  notifyUsers.mockImplementation((ids: string[], n: { kind: string; params?: Record<string, string>; url: string }) => {
    stored.push(
      getStore().then((s) =>
        s.notifications.insert(...ids.map((userId, i) => ({ id: `n-${counter++}-${i}`, userId, kind: n.kind as never, params: n.params ?? {}, url: n.url, createdAt: clock.toISOString(), read: false, expireAt: later(DAY, clock) }))),
      ),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const words = (count: number, prefix = "w") => Array.from({ length: count }, (_, i) => `${prefix}${i + 1} | answer ${i + 1}`).join("\n");

/** Puts cards into a deck the way every deck manager does, one after another (importing is for senior teachers and admins). */
const fill = (id: string, source: string) => decks.addCards(id, parseCards(source).cards, AT);

async function deck(over: Partial<decks.DeckInput> = {}, source = words(6), publish = true): Promise<string> {
  teacher();
  const id = await decks.saveDeck(null, { courseId: "c1", title: "Words", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100, ...over }, AT);
  if (source) await fill(id, source);
  if (publish) await decks.setDeckStatus(id, "published", AT);
  return id;
}

/** Answers the first `count` cards the queue offers, the way a student would. */
async function work(count: number, at: Date, over: { rating?: Rating; durationMs?: number; who?: string } = {}) {
  student(over.who);
  const { cards } = await study.loadQueue({}, at);
  const answered: string[] = [];
  for (const [i, card] of cards.slice(0, count).entries()) {
    // Like the browser: the last card of a queue that was not cut short by the batch size carries "last".
    const last = i === cards.length - 1 && cards.length < SRS.batch;
    await study.reviewCard({ cardId: card.cardId, rating: over.rating ?? 3, durationMs: over.durationMs ?? 4000, key: key(), last }, at);
    answered.push(card.cardId);
  }
  return answered;
}

const rate = (cardId: string, rating: Rating, at: Date, over: Partial<study.AnswerInput> = {}) => study.reviewCard({ cardId, rating, durationMs: 4000, key: key(), ...over }, at);

async function firstCard(deckId: string): Promise<string> {
  teacher();
  return (await decks.listCards(deckId))[0]!.id;
}

async function dayRecord(studentId: string, deckId: string, day = DAY1) {
  const { studyDays } = await getStore();
  return studyDays.findOne({ id: `${studentId}:${deckId}:${day}` });
}

/* -------------------------------------------------------------------------- */
/* Who may do what                                                            */
/* -------------------------------------------------------------------------- */

describe("who may do what", () => {
  const input = (over: Partial<decks.DeckInput> = {}): decks.DeckInput => ({ courseId: "c1", title: "Words", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100, ...over });

  it("keeps decks away from students", async () => {
    student();
    await expect(decks.saveDeck(null, input())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decks.listManagedDecks()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(progress.getClassBoard("c1")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets a teacher work only with their own courses", async () => {
    const id = await deck();
    as("teacher2", "teacher");
    await expect(decks.saveDeck(null, input())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decks.setDeckStatus(id, "archived")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decks.listCards(id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(progress.getDeckProgress(id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await decks.listManagedDecks()).toEqual([]);
  });

  it("lets a mentor work with the course they sit with, and only that one", async () => {
    mentor();
    const id = await decks.saveDeck(null, input());
    expect(await decks.listManagedDecks()).toHaveLength(1);
    await expect(decks.saveDeck(null, input({ courseId: "c2" }))).rejects.toBeInstanceOf(ForbiddenError);
    await fill(id, words(2));
    await expect(progress.getClassBoard("c1", AT)).resolves.toMatchObject({ course: { id: "c1" } });
    await expect(progress.getClassBoard("c2", AT)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets a senior teacher work with the courses of his team, and only those", async () => {
    as("senior", "senior"); // leads teacher2, who teaches c2
    const id = await decks.saveDeck(null, input({ courseId: "c2" }));
    await fill(id, words(2));
    await expect(decks.saveDeck(null, input({ courseId: "c1" }))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await decks.listManagedDecks()).toHaveLength(1);
    await expect(progress.getClassBoard("c2", AT)).resolves.toMatchObject({ course: { id: "c2" } });

    as("senior2", "senior");
    await expect(decks.listCards(id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await decks.listManagedDecks()).toEqual([]);
  });

  it("lets an admin work with every course", async () => {
    as("admin", "admin");
    await decks.saveDeck(null, input({ courseId: "c2" }));
    await decks.saveDeck(null, input({ courseId: "c1" }));
    expect(await decks.listManagedDecks()).toHaveLength(2);
    expect((await decks.listCardCourseOptions()).map((c) => c.id).sort()).toEqual(["c1", "c2"]);
  });

  it("has nothing for a teacher to study, and does not let a mentor in", async () => {
    await deck();
    teacher(); // teachers hold the student's rights, but are on no course as a student
    expect(await study.getStudyOverview(AT)).toMatchObject({ enrolled: false, decks: [] });
    expect((await study.loadQueue({}, AT)).cards).toEqual([]);
    mentor();
    await expect(study.getStudyOverview(AT)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(study.loadQueue({}, AT)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("shows a student only published decks of the courses they are on", async () => {
    await deck({ title: "Open" });
    await deck({ title: "Not ready" }, words(3), false);
    student("s1");
    expect((await study.getStudyOverview(AT)).decks.map((d) => d.title)).toEqual(["Open"]);

    student("s3"); // on another course
    const other = await study.getStudyOverview(AT);
    expect(other).toMatchObject({ enrolled: true, decks: [] });

    student("s4"); // on no course at all
    expect(await study.getStudyOverview(AT)).toMatchObject({ enrolled: false, decks: [] });
  });

  it("refuses answers for cards of a course the student is not on, or of a deck not published", async () => {
    const open = await deck();
    const draft = await deck({ title: "Draft" }, words(2), false);
    const cardOfOpen = await firstCard(open);
    const cardOfDraft = await firstCard(draft);

    student("s3");
    await expect(rate(cardOfOpen, 3, AT)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(study.loadQueue({ deckId: open }, AT)).rejects.toBeInstanceOf(NotFoundError);
    student("s1");
    await expect(rate(cardOfDraft, 3, AT)).rejects.toBeInstanceOf(NotFoundError);
    await expect(rate("nope", 3, AT)).rejects.toBeInstanceOf(NotFoundError);
  });
});

/* -------------------------------------------------------------------------- */
/* Writing decks                                                              */
/* -------------------------------------------------------------------------- */

describe("writing decks", () => {
  it("starts a deck as a draft and keeps limits inside what is allowed", async () => {
    teacher();
    const id = await decks.saveDeck(null, { courseId: "c1", title: "  Biology  ", answerMode: "type", newPerDay: 500, reviewsPerDay: 1, description: "Cells" }, AT);
    expect(await decks.getDeckForEdit(id)).toMatchObject({
      status: "draft",
      cards: 0,
      started: false,
      input: { title: "Biology", answerMode: "type", newPerDay: 50, reviewsPerDay: 10, description: "Cells" },
    });
  });

  it("keeps a deck on the course it was written for", async () => {
    const id = await deck();
    teacher();
    await expect(decks.saveDeck(id, { courseId: "c2", title: "x", answerMode: "flip", newPerDay: 5, reviewsPerDay: 50 })).rejects.toBeInstanceOf(ForbiddenError);
    as("admin", "admin");
    await expect(decks.saveDeck(id, { courseId: "c2", title: "x", answerMode: "flip", newPerDay: 5, reviewsPerDay: 50 })).rejects.toMatchObject({ code: "locked" });
  });

  it("cannot be published without cards, and tells the students once when it is", async () => {
    const id = await deck({}, "", false);
    await expect(decks.setDeckStatus(id, "published", AT)).rejects.toMatchObject({ code: "noCards" });

    await fill(id, words(3));
    await decks.setDeckStatus(id, "published", AT);
    expect(notifyUsers).toHaveBeenCalledTimes(1);
    const [ids, note] = notifyUsers.mock.calls[0] as [string[], { kind: string; params: Record<string, string> }];
    expect([...ids].sort()).toEqual(["s1", "s2"]);
    expect(note).toMatchObject({ kind: "deck-new", params: { course: "ММТ", title: "Words" } });

    await decks.setDeckStatus(id, "draft", AT);
    await decks.setDeckStatus(id, "published", AT);
    expect(notifyUsers).toHaveBeenCalledTimes(1);
  });

  it("brings cards in from text only for senior teachers and admins", async () => {
    const id = await deck({}, "", false);
    const paste = "Hello | Салом\nBook | Китоб";
    // Teachers and mentors of the course add cards one at a time.
    for (const [who, role] of [["teacher", "teacher"], ["mentor", "mentor"], ["s1", "student"], ["senior2", "senior"]] as const) {
      as(who, role);
      await expect(decks.importCards(id, paste, AT), who).rejects.toBeInstanceOf(ForbiddenError);
    }
    teacher();
    await expect(decks.addCards(id, [{ front: "Hello", back: "Салом" }], AT)).resolves.toMatchObject({ added: 1 });
    mentor();
    await expect(decks.addCards(id, [{ front: "Book", back: "Китоб" }], AT)).resolves.toMatchObject({ added: 1 });
    // An admin may import anywhere; a senior teacher into the courses of his team (senior leads teacher2, who teaches c2).
    as("admin", "admin");
    await expect(decks.importCards(id, "Pen | Ручка", AT)).resolves.toMatchObject({ added: 1 });
    as("senior", "senior");
    await expect(decks.importCards(id, "Pen | Ручка", AT)).rejects.toBeInstanceOf(ForbiddenError);
    as("teacher2", "teacher");
    const team = await decks.saveDeck(null, { courseId: "c2", title: "Team deck", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100 });
    as("senior", "senior");
    await expect(decks.importCards(team, paste, AT)).resolves.toMatchObject({ added: 2 });
    teacher();
    expect(await decks.listCards(id)).toHaveLength(3);
  });

  it("reads pasted cards, leaves out what is already in the deck and counts what it kept", async () => {
    const id = await deck({}, "", false);
    as("admin", "admin");
    const first = await decks.importCards(id, "Hello | Салом\nBook | Китоб | a thing to read\nbad line\nHello | Салом", AT);
    expect(first).toMatchObject({ added: 2, duplicates: 0, skipped: 2 });
    expect(first.issues.map((i) => i.kind).sort()).toEqual(["duplicate", "no-separator"]);

    const again = await decks.importCards(id, "book | китоб\nPen | Ручка", AT);
    expect(again).toMatchObject({ added: 1, duplicates: 1 });

    const list = await decks.listCards(id);
    expect(list.map((c) => c.front)).toEqual(["Hello", "Book", "Pen"]);
    expect(list.map((c) => c.position)).toEqual([1, 2, 3]);
    expect(list[1]!.extra).toBe("a thing to read");
    expect(await decks.getDeckHead(id)).toMatchObject({ cards: 3 });
  });

  it("refuses text without a single card, and a deck that would grow past its limit", async () => {
    const id = await deck({}, "", false);
    as("admin", "admin");
    await expect(decks.importCards(id, "just words\nno separators", AT)).rejects.toMatchObject({ code: "emptyImport" });
    await decks.importCards(id, words(1000), AT);
    await expect(decks.importCards(id, words(1, "extra"), AT)).rejects.toMatchObject({ code: "tooManyCards" });
    expect(await decks.listCards(id)).toHaveLength(1000);
  });

  it("keeps what students remember when a card is corrected", async () => {
    const id = await deck();
    const card = await firstCard(id);
    student();
    await rate(card, 3, AT);

    teacher();
    await decks.updateCard(id, card, { front: "w1 (fixed)", back: "answer 1", extra: "now with a note" }, later(MIN));
    const { cardStates } = await getStore();
    expect(await cardStates.count({ cardId: card })).toBe(1);
    expect((await decks.listCards(id))[0]).toMatchObject({ front: "w1 (fixed)", extra: "now with a note" });
    await expect(decks.updateCard(id, card, { front: " ", back: "x" })).rejects.toBeInstanceOf(CardsError);
  });

  it("forgets a card's progress with the card, and everything with the deck", async () => {
    const id = await deck();
    const card = await firstCard(id);
    student();
    await rate(card, 3, AT);
    const { cardStates, studyDays, cards, decks: deckCol } = await getStore();

    teacher();
    await decks.deleteCard(id, card, AT);
    expect(await cardStates.count({ cardId: card })).toBe(0);
    expect(await decks.getDeckHead(id)).toMatchObject({ cards: 5 });

    student();
    await rate((await study.loadQueue({}, AT)).cards[0]!.cardId, 3, AT);
    teacher();
    await decks.deleteDeck(id);
    expect([await cardStates.count({}), await studyDays.count({}), await cards.count({}), await deckCol.count({})]).toEqual([0, 0, 0, 0]);
  });

  it("copies a deck with its cards, without anybody's progress", async () => {
    const id = await deck({ answerMode: "type", newPerDay: 7 });
    const card = await firstCard(id);
    student();
    await study.answerTyped({ cardId: card, text: "answer 1", durationMs: 4000, key: key() }, AT);

    as("admin", "admin");
    const copy = await decks.copyDeck(id, "c2", AT);
    expect(await decks.getDeckHead(copy)).toMatchObject({ courseId: "c2", status: "draft", cards: 6, answerMode: "type" });
    expect((await decks.listCards(copy)).map((c) => c.front)).toEqual(["w1", "w2", "w3", "w4", "w5", "w6"]);
    const { cardStates } = await getStore();
    expect(await cardStates.count({ deckId: copy })).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* A course that was sent back                                                */
/* -------------------------------------------------------------------------- */

describe("a course that was sent back to its teacher", () => {
  const input = (over: Partial<decks.DeckInput> = {}): decks.DeckInput => ({ courseId: "c1", title: "Words", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100, ...over });
  const setStatus = async (id: string, status: string) => {
    const { courses } = await getStore();
    await courses.update({ id }, { $set: { status } } as never);
  };
  const ids = async () => (await decks.listCardCourseOptions()).map((c) => c.id);

  it("is not offered for a new deck or a copy, to anybody who writes decks", async () => {
    await setStatus("c1", "rejected");
    teacher();
    expect(await ids()).toEqual([]);
    mentor();
    expect(await ids()).toEqual([]);
    as("admin", "admin");
    expect(await ids()).toEqual(["c2"]);
    await setStatus("c1", "archived");
    expect(await ids()).toEqual(["c2"]);
  });

  it("is still offered while it is a draft, waits for a decision or is open: decks are prepared before a course starts", async () => {
    for (const status of ["draft", "pending", "published"]) {
      await setStatus("c1", status);
      teacher();
      expect(await ids(), status).toEqual(["c1"]);
    }
  });

  it("takes no new deck and no copy even when the page is bypassed, and says why", async () => {
    const id = await deck();
    await setStatus("c1", "rejected");
    for (const who of [teacher, mentor, () => as("admin", "admin")]) {
      who();
      await expect(decks.saveDeck(null, input())).rejects.toMatchObject({ code: "courseClosed" });
      await expect(decks.copyDeck(id, "c1", AT)).rejects.toMatchObject({ code: "courseClosed" });
    }
    await setStatus("c1", "archived");
    teacher();
    await expect(decks.saveDeck(null, input())).rejects.toMatchObject({ code: "courseClosed" });
    expect(await (await getStore()).decks.count({})).toBe(1);
  });

  it("does not tell somebody else's course from a missing one by its status", async () => {
    await setStatus("c2", "rejected");
    teacher(); // c2 is teacher2's
    await expect(decks.saveDeck(null, input({ courseId: "c2" }))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decks.saveDeck(null, input({ courseId: "nope" }))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("leaves the decks that are already on it where they are, and still lets them be copied out", async () => {
    const id = await deck();
    await setStatus("c1", "rejected");
    teacher();
    expect((await decks.listManagedDecks()).map((d) => d.id)).toEqual([id]);
    await expect(decks.saveDeck(id, input({ title: "Words 2" }))).resolves.toBe(id);
    expect(await decks.getDeckHead(id)).toMatchObject({ title: "Words 2", courseId: "c1" });
    await expect(fill(id, "extra | card")).resolves.toMatchObject({ added: 1 });
    await decks.setDeckStatus(id, "draft", AT);

    as("admin", "admin");
    const copy = await decks.copyDeck(id, "c2", AT);
    expect(await decks.getDeckHead(copy)).toMatchObject({ courseId: "c2", status: "draft", cards: 7 });
  });
});

/* -------------------------------------------------------------------------- */
/* The queue                                                                  */
/* -------------------------------------------------------------------------- */

describe("the queue", () => {
  it("offers new cards in the order they were written, as many as the deck allows a day", async () => {
    await deck({ newPerDay: 4 }, words(10));
    student();
    const queue = await study.loadQueue({}, AT);
    expect(queue.cards.map((c) => c.front)).toEqual(["w1", "w2", "w3", "w4"]);
    expect(queue.remaining).toEqual({ new: 4, learning: 0, review: 0 });
    expect(queue.cards.every((c) => c.kind === "new" && c.dueIn === 0)).toBe(true);
    expect(queue.cards[0]!.intervals[0]).toBe(60);
  });

  it("sends one batch at a time, and never a card the browser already holds", async () => {
    await deck({ newPerDay: 30 }, words(40));
    student();
    const first = await study.loadQueue({}, AT);
    expect(first.cards).toHaveLength(SRS.batch);
    expect(first.remaining.new).toBe(30);

    const second = await study.loadQueue({ exclude: first.cards.map((c) => c.cardId) }, AT);
    expect(second.cards).toHaveLength(10); // the daily limit counts the 20 the browser holds
    expect(new Set([...first.cards, ...second.cards].map((c) => c.cardId)).size).toBe(30);
    const third = await study.loadQueue({ exclude: [...first.cards, ...second.cards].map((c) => c.cardId) }, AT);
    expect(third.cards).toEqual([]);
  });

  it("keeps the answer of a typed deck on the server", async () => {
    const id = await deck({ answerMode: "type" }, "Hello | Салом | a greeting");
    student();
    const [card] = (await study.loadQueue({}, AT)).cards;
    expect(card).toMatchObject({ mode: "type", front: "Hello" });
    expect(JSON.stringify(card)).not.toContain("Салом");
    expect(JSON.stringify(card)).not.toContain("greeting");
    expect(card!.deckId).toBe(id);
  });

  it("puts cards on a learning step first, with the time they come back", async () => {
    await deck({ newPerDay: 3 }, words(6));
    student();
    const [a] = (await study.loadQueue({}, AT)).cards;
    await rate(a!.cardId, 1, AT); // forgotten: back in a minute

    const queue = await study.loadQueue({}, later(30_000));
    expect(queue.cards[0]).toMatchObject({ cardId: a!.cardId, kind: "learning", dueIn: 30 });
    expect(queue.cards.slice(1).every((c) => c.kind === "new")).toBe(true);
    expect(queue.remaining).toEqual({ new: 2, learning: 1, review: 0 });
  });

  it("is empty once everything is learned, and brings the cards back on their day", async () => {
    await deck({ newPerDay: 2 }, words(2));
    student();
    const [a, b] = (await study.loadQueue({}, AT)).cards;
    const easy = await rate(a!.cardId, 4, AT);
    await rate(b!.cardId, 4, AT);
    expect((await study.loadQueue({}, AT)).cards).toEqual([]);

    const tomorrow = later(easy.next.dueIn * 1000 + 6 * 3_600_000);
    const queue = await study.loadQueue({}, tomorrow);
    expect(queue.cards.map((c) => c.kind)).toEqual(["review", "review"]);
    expect(queue.cards.every((c) => c.dueIn === 0)).toBe(true);
  });

  it("limits repetitions per day, counting the ones already done", async () => {
    await deck({ newPerDay: 12, reviewsPerDay: 10 }, words(12));
    student();
    for (const c of (await study.loadQueue({}, AT)).cards) await rate(c.cardId, 4, AT);
    for (const c of (await study.loadQueue({}, AT)).cards) await rate(c.cardId, 4, AT);

    // A month later all twelve are due, but a day takes ten of them.
    const month = later(30 * DAY);
    const queue = await study.loadQueue({}, month);
    expect(queue.cards).toHaveLength(10);
    expect(queue.remaining).toEqual({ new: 0, learning: 0, review: 10 });
    for (const c of queue.cards) await rate(c.cardId, 4, month);
    expect(await study.loadQueue({}, month)).toMatchObject({ cards: [], remaining: { review: 0 } });
  });
});

/* -------------------------------------------------------------------------- */
/* Answers                                                                    */
/* -------------------------------------------------------------------------- */

describe("answers", () => {
  it("schedules the card and writes the day's totals", async () => {
    const id = await deck();
    student();
    const [a, b, c] = (await study.loadQueue({}, AT)).cards;
    const good = await rate(a!.cardId, 3, AT, { durationMs: 5000 });
    expect(good).toMatchObject({ applied: true, next: { dueIn: 600 } });
    expect(good.remaining).toBeUndefined();
    await rate(b!.cardId, 1, AT, { durationMs: 700 }); // forgotten, and too fast to have been read
    await rate(c!.cardId, 4, AT, { durationMs: 90_000 });

    expect(await dayRecord("s1", id)).toMatchObject({ newCards: 3, learns: 3, reviews: 0, again: 1, rushed: 1, ms: 5000 + 700 + SRS.maxCardMs, cleared: false });
    const { cardStates, reviewLogs } = await getStore();
    expect(await cardStates.count({ studentId: "s1" })).toBe(3);
    expect(await reviewLogs.count({ studentId: "s1" })).toBe(3);
  });

  it("counts a repetition as a repetition, and a learning step as learning", async () => {
    const id = await deck({}, words(1));
    student();
    const [a] = (await study.loadQueue({}, AT)).cards;
    await rate(a!.cardId, 3, AT); // new → learning
    await rate(a!.cardId, 3, later(10 * MIN)); // second step → review
    const due = later(2 * DAY);
    await rate(a!.cardId, 3, due);

    expect(await dayRecord("s1", id)).toMatchObject({ newCards: 1, learns: 2, reviews: 0 });
    expect(await dayRecord("s1", id, "2026-03-04")).toMatchObject({ newCards: 0, learns: 0, reviews: 1 });
  });

  it("counts an answer that is sent twice once", async () => {
    const id = await deck();
    student();
    const [a] = (await study.loadQueue({}, AT)).cards;
    const sent = { cardId: a!.cardId, rating: 3 as Rating, durationMs: 4000, key: "same-tap" };
    const first = await study.reviewCard(sent, AT);
    const retry = await study.reviewCard(sent, later(2000));

    expect(first.applied).toBe(true);
    expect(retry.applied).toBe(false);
    expect(retry.next.intervals).toEqual(first.next.intervals);
    expect(retry.next.dueIn).toBe(first.next.dueIn - 2); // the same card, two seconds later
    expect(await dayRecord("s1", id)).toMatchObject({ learns: 1, newCards: 1 });
    const { reviewLogs } = await getStore();
    expect(await reviewLogs.count({})).toBe(1);
  });

  it("counts two different answers to one card at the same moment once", async () => {
    const id = await deck();
    student();
    const [a] = (await study.loadQueue({}, AT)).cards;
    const results = await Promise.all([
      study.reviewCard({ cardId: a!.cardId, rating: 3, durationMs: 4000, key: "tab-1" }, AT),
      study.reviewCard({ cardId: a!.cardId, rating: 1, durationMs: 4000, key: "tab-2" }, AT),
    ]);
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    expect(await dayRecord("s1", id)).toMatchObject({ learns: 1, newCards: 1 });
  });

  it("changes nothing for a card that is not up today", async () => {
    const id = await deck({}, words(1));
    student();
    const [a] = (await study.loadQueue({}, AT)).cards;
    const easy = await rate(a!.cardId, 4, AT); // learned for days
    const again = await rate(a!.cardId, 4, later(5 * MIN));

    expect(again.applied).toBe(false);
    expect(again.next.dueIn).toBeGreaterThan(easy.next.dueIn - 600);
    expect(await dayRecord("s1", id)).toMatchObject({ learns: 1 });
  });

  it("does not let new cards past the daily limit, even when asked for by hand", async () => {
    const id = await deck({ newPerDay: 2 }, words(5));
    const cards = (await decks.listCards(id)).map((c) => c.id);
    student();
    expect((await rate(cards[0]!, 3, AT)).applied).toBe(true);
    expect((await rate(cards[1]!, 3, AT)).applied).toBe(true);
    expect((await rate(cards[2]!, 3, AT)).applied).toBe(false);
    expect((await rate(cards[2]!, 3, later(DAY))).applied).toBe(true); // tomorrow
  });

  it("goes by the study day, which starts at 05:00 in Dushanbe", async () => {
    const id = await deck({ newPerDay: 3 }, words(6));
    student();
    const [a, b] = (await study.loadQueue({}, AT)).cards;
    await rate(a!.cardId, 3, new Date("2026-03-02T23:30:00Z")); // 04:30 on 3 March: still the 2nd
    await rate(b!.cardId, 3, new Date("2026-03-03T00:30:00Z")); // 05:30: the 3rd has begun
    expect(await dayRecord("s1", id, "2026-03-02")).toMatchObject({ newCards: 1 });
    expect(await dayRecord("s1", id, "2026-03-03")).toMatchObject({ newCards: 1 });
  });

  it("marks the day cleared only when nothing at all is left", async () => {
    const id = await deck({ newPerDay: 2 }, words(2));
    student();
    const [a, b] = (await study.loadQueue({}, AT)).cards;

    // The browser claims it is finished after the first card: the second is still waiting.
    const early = await rate(a!.cardId, 4, AT, { last: true });
    expect(early.remaining).toEqual({ new: 1, learning: 0, review: 0 });
    expect(await dayRecord("s1", id)).toMatchObject({ cleared: false });

    const end = await rate(b!.cardId, 4, AT, { last: true });
    expect(end.remaining).toEqual({ new: 0, learning: 0, review: 0 });
    expect(await dayRecord("s1", id)).toMatchObject({ cleared: true });
  });

  it("reports what is left of the deck being studied, and clears the day by what is left everywhere", async () => {
    const small = await deck({ title: "Small", newPerDay: 1 }, words(1));
    const big = await deck({ title: "Big", newPerDay: 5 }, words(5, "b"));
    student();
    const queue = await study.loadQueue({ deckId: small }, AT);
    const done = await rate(queue.cards[0]!.cardId, 4, AT, { last: true, deckId: small });
    expect(done.remaining).toEqual({ new: 0, learning: 0, review: 0 });
    expect(await dayRecord("s1", small)).toMatchObject({ cleared: false }); // the other deck still has work
    expect((await study.loadQueue({ deckId: big }, AT)).remaining.new).toBe(5);
  });
});

/* -------------------------------------------------------------------------- */
/* Typed answers                                                              */
/* -------------------------------------------------------------------------- */

describe("typed answers", () => {
  const typed = (cardId: string, text: string, at = AT, over: Partial<study.AnswerInput> = {}) => study.answerTyped({ cardId, text, durationMs: 6000, key: key(), ...over }, at);

  it("are judged by the server: right is Good, wrong is Again", async () => {
    const id = await deck({ answerMode: "type" }, "бежать | to run / to manage\nпрекрасный | beautiful | a word");
    student();
    const [run, nice] = (await study.loadQueue({}, AT)).cards;

    const wrong = await typed(run!.cardId, "to walk");
    expect(wrong).toMatchObject({ applied: true, correct: false, expected: "to run / to manage" });
    const right = await typed(nice!.cardId, "  Beautiful!  ");
    expect(right).toMatchObject({ correct: true, expected: "beautiful", extra: "a word" });
    expect(right.next.dueIn).toBe(600); // Good on a new card
    expect(wrong.next.dueIn).toBe(60); // Again on a new card
    expect(await dayRecord("s1", id)).toMatchObject({ learns: 2, again: 1 });
  });

  it("accept any of the answers written on the card, and forgive a missing Tajik keyboard", async () => {
    await deck({ answerMode: "type" }, "Pen | қалам / ручка\nSix | шаш (number)");
    student();
    const [pen, six] = (await study.loadQueue({}, AT)).cards;
    expect((await typed(pen!.cardId, "калам")).correct).toBe(true);
    expect((await typed(six!.cardId, "шаш")).correct).toBe(true);
  });

  it("cannot be skipped by sending a rating, and rating decks do not take typed answers", async () => {
    const typedDeck = await deck({ answerMode: "type", title: "Typed" }, "A | a");
    const flipDeck = await deck({ answerMode: "flip", title: "Flip" }, "B | b");
    student();
    const queue = await study.loadQueue({}, AT);
    const t = queue.cards.find((c) => c.deckId === typedDeck)!;
    const f = queue.cards.find((c) => c.deckId === flipDeck)!;

    await expect(rate(t.cardId, 4, AT)).rejects.toMatchObject({ code: "wrongMode" });
    await expect(typed(f.cardId, "b")).rejects.toMatchObject({ code: "wrongMode" });
  });

  it("count an answer that is sent twice once, and give the same verdict again", async () => {
    const id = await deck({ answerMode: "type" }, "A | a");
    student();
    const [card] = (await study.loadQueue({}, AT)).cards;
    const sent = { cardId: card!.cardId, text: "a", durationMs: 4000, key: "tap" };
    const first = await study.answerTyped(sent, AT);
    const retry = await study.answerTyped(sent, later(1000));
    expect([first.applied, retry.applied]).toEqual([true, false]);
    expect(retry).toMatchObject({ correct: true, expected: "a" });
    expect(await dayRecord("s1", id)).toMatchObject({ learns: 1 });
  });
});

/* -------------------------------------------------------------------------- */
/* Streaks                                                                    */
/* -------------------------------------------------------------------------- */

describe("the streak", () => {
  it("grows with each day of ten careful answers, waits for today, and breaks when a day is missed", async () => {
    await deck({ newPerDay: 10 }, words(60));
    const day = (n: number) => later(n * DAY);

    student();
    expect((await study.getStudyOverview(day(0))).streak).toEqual({ days: 0, todayCounts: false });

    await work(9, day(0));
    expect(await study.getStudyOverview(day(0))).toMatchObject({ answersToday: 9, streak: { days: 0, todayCounts: false } });
    await work(1, day(0));
    expect((await study.getStudyOverview(day(0))).streak).toEqual({ days: 1, todayCounts: true });

    await work(10, day(1));
    expect((await study.getStudyOverview(day(1))).streak).toEqual({ days: 2, todayCounts: true });

    // The next morning nothing has been done yet, and the streak is still there.
    expect((await study.getStudyOverview(later(2 * DAY - 3 * 3_600_000))).streak).toEqual({ days: 2, todayCounts: false });
    // A day passes with nothing studied.
    expect((await study.getStudyOverview(day(3))).streak).toEqual({ days: 0, todayCounts: false });

    // Tapping through the cards without reading them is not studying.
    await work(10, day(3), { durationMs: 400 });
    expect(await study.getStudyOverview(day(3))).toMatchObject({ answersToday: 0, streak: { days: 0, todayCounts: false } });
  });

  it("is kept by a small queue that was cleared", async () => {
    await deck({ newPerDay: 3 }, words(3));
    student();
    const cards = (await study.loadQueue({}, AT)).cards;
    for (const [i, c] of cards.entries()) await rate(c.cardId, 4, AT, { last: i === cards.length - 1 });
    expect(await study.getStudyOverview(AT)).toMatchObject({ answersToday: 3, streak: { days: 1, todayCounts: true } });
  });

  it("shows the last seven days, and counts what was learned", async () => {
    await deck({ newPerDay: 10 }, words(20));
    await work(10, AT, { rating: 4 });
    student();
    const overview = await study.getStudyOverview(later(2 * DAY));
    expect(overview.week).toHaveLength(7);
    expect(overview.week.map((d) => d.answers)).toEqual([0, 0, 0, 0, 10, 0, 0]);
    expect(overview.week[4]).toMatchObject({ day: DAY1, kept: true });
    expect(overview).toMatchObject({ cards: 20, goal: SRS.streakMinAnswers });
    expect(overview.decks[0]).toMatchObject({ seen: 10, cards: 20, left: { new: 10 } });
  });
});

/* -------------------------------------------------------------------------- */
/* What the teacher sees                                                      */
/* -------------------------------------------------------------------------- */

describe("the class board", () => {
  it("puts those who have not started first, and tells the finished from the rest", async () => {
    await deck({ newPerDay: 3 }, words(3));
    await work(3, AT, { rating: 4, who: "s1" }); // all three, learned for days
    await work(1, AT, { rating: 3, who: "s2" }); // one of three

    mentor();
    const board = await progress.getClassBoard("c1", AT);
    expect(board.course).toEqual({ id: "c1", title: "ММТ" });
    expect(board.decks.map((d) => d.cards)).toEqual([3]);
    expect(board.summary).toEqual({ students: 2, done: 1, started: 1, idle: 0, none: 0 });
    expect(board.rows.map((r) => [r.studentId, r.status])).toEqual([["s2", "started"], ["s1", "done"]]);
    expect(board.rows[1]).toMatchObject({ answersToday: 3, left: 0, seen: 3, cards: 3, streak: 1 });
    expect(board.rows[0]).toMatchObject({ answersToday: 1, left: 3 }); // 2 new + the one on a step
  });

  it("lists a student who has not touched anything as idle, with what is waiting for them", async () => {
    await deck({ newPerDay: 5 }, words(8));
    teacher();
    const board = await progress.getClassBoard("c1", AT);
    expect(board.rows.map((r) => [r.studentId, r.status, r.left, r.answersToday, r.streak, r.lastStudiedDay])).toEqual([
      ["s1", "idle", 5, 0, 0, undefined],
      ["s2", "idle", 5, 0, 0, undefined],
    ]);
  });

  it("shows nobody as idle when no deck is published", async () => {
    await deck({}, words(2), false);
    teacher();
    const board = await progress.getClassBoard("c1", AT);
    expect(board.decks).toEqual([]);
    expect(board.rows).toEqual([]);
  });

  it("shows how carefully the cards were answered", async () => {
    await deck({ newPerDay: 4 }, words(4));
    student();
    const [a, b, c, d] = (await study.loadQueue({}, AT)).cards;
    await rate(a!.cardId, 1, AT, { durationMs: 500 });
    for (const x of [b, c, d]) await rate(x!.cardId, 3, AT, { durationMs: 7000 });

    teacher();
    const row = (await progress.getClassBoard("c1", AT)).rows.find((r) => r.studentId === "s1")!;
    expect(row).toMatchObject({ accuracy: 75, rushed: 25, minutes: 0, lastStudiedDay: DAY1 });
  });

  it("shows the streak and the days of the week", async () => {
    await deck({ newPerDay: 10 }, words(40));
    await work(10, AT);
    await work(10, later(DAY));
    teacher();
    const row = (await progress.getClassBoard("c1", later(DAY))).rows.find((r) => r.studentId === "s1")!;
    expect(row).toMatchObject({ streak: 2, streakCapped: false, lastStudiedDay: "2026-03-03" });
    expect(row.week.slice(-2)).toEqual([{ answers: 10, kept: true }, { answers: 10, kept: true }]);
  });

  it("counts the streak and the week over every deck of the course, on the board of one deck as well", async () => {
    const a = await deck({ title: "A", newPerDay: 10 }, words(20, "a"));
    const b = await deck({ title: "B", newPerDay: 10 }, words(20, "b"));
    student();
    // Ten careful answers today, all of them on deck A.
    for (const c of (await study.loadQueue({ deckId: a }, AT)).cards.slice(0, 10)) await rate(c.cardId, 3, AT);

    teacher();
    const onA = (await progress.getDeckProgress(a, AT)).rows.find((r) => r.studentId === "s1")!;
    const onB = (await progress.getDeckProgress(b, AT)).rows.find((r) => r.studentId === "s1")!;
    // The habit is the student's, whichever deck the teacher is looking at...
    for (const row of [onA, onB]) {
      expect(row.streak).toBe(1);
      expect(row.week.at(-1)).toEqual({ answers: 10, kept: true });
    }
    // ...while today, the last day and the quality of the answers are about the deck itself.
    expect(onA).toMatchObject({ status: "started", answersToday: 10, lastStudiedDay: DAY1, accuracy: 100, rushed: 0 });
    expect(onB).toMatchObject({ status: "idle", answersToday: 0, left: 10, accuracy: null, rushed: null });
    expect(onB.lastStudiedDay).toBeUndefined();
  });

  it("finds the cards students forget most", async () => {
    const id = await deck({ newPerDay: 3 }, "Easy | one\nHard | two\nTricky | three");
    const cards = await decks.listCards(id);
    const hard = cards.find((c) => c.front === "Hard")!;
    const tricky = cards.find((c) => c.front === "Tricky")!;

    for (const who of ["s1", "s2"]) {
      student(who);
      for (const c of cards) await rate(c.id, 4, AT);
      const due = later(30 * DAY);
      await rate(hard.id, 1, due); // forgotten by both
      if (who === "s1") await rate(tricky.id, 1, due); // by one of them
    }

    teacher();
    const result = await progress.getDeckProgress(id, later(30 * DAY));
    expect(result.hardest.map((c) => [c.front, c.lapses, c.students])).toEqual([["Hard", 2, 2], ["Tricky", 1, 1]]);
    expect(result.hardest[0]).toMatchObject({ back: "two" });
    expect(result.deck).toMatchObject({ id, title: "Words", status: "published", cards: 3, courseTitle: "ММТ" });
    expect(result.rows.every((r) => r.seen === 3)).toBe(true);
  });

  it("counts mastered cards: those that will not come back for weeks", async () => {
    const id = await deck({ newPerDay: 1 }, words(1));
    student();
    let at = AT;
    let result = await study.loadQueue({}, at);
    // Answering "Easy" each time a card comes back makes the gaps grow.
    for (let i = 0; i < 6 && result.cards.length; i++) {
      const r = await rate(result.cards[0]!.cardId, 4, at);
      at = later(r.next.dueIn * 1000 + 3_600_000, at);
      result = await study.loadQueue({}, at);
    }
    teacher();
    const row = (await progress.getDeckProgress(id, later(400 * DAY))).rows.find((r) => r.studentId === "s1")!;
    expect(row.mastered).toBe(1);
  });
});

describe("reminders", () => {
  it("go to students who still have cards today, once per day", async () => {
    await deck({ newPerDay: 3 }, words(3));
    await work(3, AT, { rating: 4, who: "s1" }); // finished
    await flush();
    notifyUsers.mockClear();
    teacher();

    const sent = await progress.remindStudents("c1", AT);
    expect(sent).toEqual({ sent: 1, skipped: 0 });
    expect(notifyUsers).toHaveBeenCalledTimes(1);
    expect(notifyUsers).toHaveBeenCalledWith(["s2"], { kind: "cards-remind", params: { count: "3" }, url: "/dashboard/cards" });
    await flush();

    as("mentor", "mentor"); // a colleague presses the button as well
    expect(await progress.remindStudents("c1", later(MIN))).toEqual({ sent: 0, skipped: 1 });
    expect(notifyUsers).toHaveBeenCalledTimes(1);

    clock = later(DAY);
    teacher();
    // A new day: the one who did not study is reminded again; the other has nothing due yet.
    expect(await progress.remindStudents("c1", later(DAY))).toEqual({ sent: 1, skipped: 0 });
  });

  it("belong to a teacher's own courses", async () => {
    await deck({}, words(2));
    as("teacher2", "teacher");
    await expect(progress.remindStudents("c1", AT)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("the daily reminder", () => {
  const HOUR = 60 * MIN;
  /** 16:00 in Dushanbe on the study day of AT: the hour the reminders open. */
  const FOUR = later(2 * HOUR);

  /** One run of the job, at this moment. The test clock dates the notifications it stores. */
  const send = (at: Date, over: Parameters<typeof sendCardReminders>[1] = {}) => {
    clock = at;
    return sendCardReminders(+at, over);
  };
  type Call = [string[], { kind: string; params?: Record<string, string>; url: string }];
  /** The reminders the job sent (not the "new deck" notice that publishing the deck sent): who got each, the wording and the numbers. */
  const pushes = () =>
    (notifyUsers.mock.calls as Call[]).filter(([, n]) => n.kind.startsWith("cards-")).map(([ids, n]) => ({ ids: [...ids].sort(), kind: n.kind, params: n.params }));

  it("sends nothing outside its hours", async () => {
    await deck({ newPerDay: 3 }, words(3));
    // Noon, school time, ten minutes past the hour, the middle of the hour, nine in the evening, midnight.
    for (const at of [later(-2 * HOUR), AT, later(2 * HOUR + 10 * MIN), later(2 * HOUR + 35 * MIN), later(7 * HOUR), later(10 * HOUR)]) {
      expect(await send(at), at.toISOString()).toBe(0);
    }
    expect(pushes()).toEqual([]);
  });

  it("reminds the students who have cards waiting, the whole class in one go", async () => {
    await deck({ newPerDay: 3 }, words(3));
    expect(await send(FOUR)).toBe(2); // s1 and s2; s3 is on a course with no cards
    expect(pushes()).toEqual([{ ids: ["s1", "s2"], kind: "cards-remind", params: { count: "3" } }]);
    expect((notifyUsers.mock.calls as Call[]).find(([, n]) => n.kind === "cards-remind")?.[1].url).toBe("/dashboard/cards");
  });

  it("names the number each student's own screen shows, over all their courses", async () => {
    await deck({ newPerDay: 3 }, words(3)); // c1: s1, s2
    const { enrollments } = await getStore();
    await enrollments.insert({ id: "e9", courseId: "c2", studentId: "s1", lessonsDone: 0, enrolledAt: AT.toISOString() });
    as("teacher2", "teacher");
    const second = await decks.saveDeck(null, { courseId: "c2", title: "Verbs", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100 }, AT);
    await fill(second, words(4, "v"));
    await decks.setDeckStatus(second, "published", AT);

    expect(await send(FOUR)).toBe(3);
    expect(pushes()).toEqual(
      expect.arrayContaining([
        { ids: ["s1"], kind: "cards-remind", params: { count: "7" } },
        { ids: ["s2"], kind: "cards-remind", params: { count: "3" } },
        { ids: ["s3"], kind: "cards-remind", params: { count: "4" } },
      ]),
    );
    student("s1");
    expect(totalOf((await study.getStudyOverview(FOUR)).left)).toBe(7);
  });

  it("leaves alone a student who has already studied enough today", async () => {
    await deck({ newPerDay: 10 }, words(30));
    await work(SRS.streakMinAnswers, AT, { who: "s1" });
    // s1 still has cards waiting, so it is the streak that keeps them out of the reminder, not an empty queue.
    expect((await progress.studentsWithCardsWaiting(FOUR)).get("s1")).toBeGreaterThan(0);

    expect(await send(FOUR)).toBe(1);
    expect(pushes()).toEqual([{ ids: ["s2"], kind: "cards-remind", params: { count: "10" } }]);
  });

  it("leaves alone a student who has finished", async () => {
    await deck({ newPerDay: 3 }, words(3));
    await work(3, AT, { rating: 4, who: "s1" });
    expect(await send(FOUR)).toBe(1);
    expect(pushes()).toEqual([{ ids: ["s2"], kind: "cards-remind", params: { count: "3" } }]);
  });

  it("leaves alone an account that is suspended", async () => {
    await deck({ newPerDay: 3 }, words(3));
    await (await getStore()).users.update({ id: "s2" }, { $set: { status: "suspended" } });
    expect(await send(FOUR)).toBe(1);
    expect(pushes()).toEqual([{ ids: ["s1"], kind: "cards-remind", params: { count: "3" } }]);
  });

  it("says nothing about a deck that is not published", async () => {
    await deck({ newPerDay: 3 }, words(3), false);
    expect(await send(FOUR)).toBe(0);
    expect(pushes()).toEqual([]);
  });

  it("tells a student with a streak that it is at risk, and the others plainly", async () => {
    await deck({ newPerDay: 10 }, words(60));
    await work(10, AT, { who: "s1" });
    await work(10, later(DAY), { who: "s1" });
    const at = later(2 * DAY + 2 * HOUR); // the third day, four in the afternoon, nothing studied yet today

    student("s1");
    const overview = await study.getStudyOverview(at);
    expect(overview.streak).toEqual({ days: 2, todayCounts: false });

    expect(await send(at)).toBe(2);
    const sent = pushes();
    expect(sent).toHaveLength(2);
    expect(sent).toContainEqual({ ids: ["s1"], kind: "cards-streak", params: { count: String(totalOf(overview.left)), days: "2" } });
    expect(sent).toContainEqual({ ids: ["s2"], kind: "cards-remind", params: { count: "10" } });
    expect(totalOf(overview.left)).toBeGreaterThan(0);

    // The teacher's button knows about both wordings.
    await flush();
    teacher();
    expect(await progress.remindStudents("c1", at)).toEqual({ sent: 0, skipped: 2 });
  });

  it("does not remind a student for a streak of a single day", async () => {
    await deck({ newPerDay: 10 }, words(60));
    await work(10, AT, { who: "s1" });
    const at = later(DAY + 2 * HOUR);
    expect(await send(at)).toBe(2);
    expect(pushes().flatMap((p) => p.ids).sort()).toEqual(["s1", "s2"]);
    expect(pushes().every((p) => p.kind === "cards-remind")).toBe(true);
  });

  it("reminds once a day: the next run finds nobody, and neither does the teacher's button", async () => {
    await deck({ newPerDay: 3 }, words(3));
    expect(await send(FOUR)).toBe(2);
    await flush();
    expect(await send(later(2 * HOUR + 5 * MIN))).toBe(0);
    expect(await send(later(3 * HOUR))).toBe(0);
    await flush();
    teacher();
    expect(await progress.remindStudents("c1", later(3 * HOUR + MIN))).toEqual({ sent: 0, skipped: 2 });
    expect(pushes()).toHaveLength(1);
  });

  it("does not repeat what the teacher's button has already sent that day", async () => {
    await deck({ newPerDay: 3 }, words(3));
    clock = later(HOUR);
    teacher();
    expect(await progress.remindStudents("c1", later(HOUR))).toEqual({ sent: 2, skipped: 0 });
    await flush();
    notifyUsers.mockClear();

    expect(await send(FOUR)).toBe(0);
    expect(pushes()).toEqual([]);
  });

  it("starts afresh on the next study day", async () => {
    await deck({ newPerDay: 3 }, words(3));
    expect(await send(FOUR)).toBe(2);
    await flush();
    expect(await send(later(DAY + 2 * HOUR))).toBe(2);
  });

  it("reminds a few at a time when it is told to, and the next run carries on", async () => {
    await deck({ newPerDay: 3 }, words(3));
    expect(await send(FOUR, { perRun: 1 })).toBe(1);
    await flush();
    expect(await send(later(2 * HOUR + 5 * MIN), { perRun: 1 })).toBe(1);
    await flush();
    expect(await send(later(3 * HOUR), { perRun: 1 })).toBe(0);
    expect(pushes().flatMap((p) => p.ids).sort()).toEqual(["s1", "s2"]);
  });

  it("opens at the hour in CARDS_REMIND_HOUR", async () => {
    await deck({ newPerDay: 3 }, words(3));
    vi.stubEnv("CARDS_REMIND_HOUR", "18");
    try {
      expect(await send(FOUR)).toBe(0);
      expect(await send(later(4 * HOUR))).toBe(2); // 18:00
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Studying on the student's own device                                       */
/* -------------------------------------------------------------------------- */

describe("a device that keeps the cards", () => {
  const HOUR = 60 * MIN;
  const given = (cardId: string, rating: Rating, at: Date, over: Partial<OfflineAnswer> = {}): OfflineAnswer => ({ key: key(), cardId, rating, durationMs: 4000, at: +at, ...over });
  const sync = (answers: OfflineAnswer[], now: Date, uid = "s1") => study.syncAnswers({ uid, answers }, now);
  const statuses = (r: { results: Array<{ status: string }> }) => r.results.map((x) => x.status);
  const stateOf = async (studentId: string, cardId: string) => (await getStore()).cardStates.findOne({ id: `${studentId}:${cardId}` });
  const cardIds = async (deckId: string) => {
    teacher();
    return (await decks.listCards(deckId)).map((c) => c.id);
  };

  describe("the queue", () => {
    it("can hold a whole day's work, and says whose it is and what time the server has", async () => {
      await deck({ newPerDay: 30 }, words(40));
      student();
      const queue = await study.loadQueue({ limit: SRS.prefetch }, AT);
      expect(queue.cards).toHaveLength(30);
      expect(queue).toMatchObject({ uid: "s1", serverNow: +AT, remaining: { new: 30, learning: 0, review: 0 } });
      expect(queue.cards.every((c) => c.memory === undefined)).toBe(true); // a card never answered has no memory yet

      expect((await study.loadQueue({ limit: 5 }, AT)).cards).toHaveLength(5);
      expect((await study.loadQueue({ limit: 0 }, AT)).cards).toHaveLength(1);
      expect((await study.loadQueue({ limit: Number.NaN }, AT)).cards).toHaveLength(SRS.batch);
      expect((await study.loadQueue({}, AT)).cards).toHaveLength(SRS.batch);
    });

    it("hands over what FSRS remembers of a card, so the device can schedule it", async () => {
      await deck({}, words(2));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      await rate(a!.cardId, 1, AT);

      const queue = await study.loadQueue({ limit: SRS.prefetch }, later(MIN));
      const mine = queue.cards.find((c) => c.cardId === a!.cardId)!;
      expect(mine.kind).toBe("learning");
      expect(mine.memory).toEqual(review(emptyMemory(AT), 1, AT));
      // Only what the scheduler needs, none of the bookkeeping of the record.
      expect(Object.keys(mine.memory!).sort()).toEqual(["difficulty", "due", "lapses", "lastReview", "learningSteps", "reps", "scheduledDays", "stability", "state"]);
    });

    it("keeps typed decks to the server: no answer, and no memory", async () => {
      await deck({ answerMode: "type" }, "capital of France | Paris");
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      await study.answerTyped({ cardId: a!.cardId, text: "london", durationMs: 4000, key: key() }, AT);
      const [again] = (await study.loadQueue({ limit: SRS.prefetch }, later(MIN))).cards;
      expect(again).toMatchObject({ cardId: a!.cardId, kind: "learning" });
      expect(again!.back).toBeUndefined();
      expect(again!.memory).toBeUndefined();
    });
  });

  describe("syncing answers", () => {
    it("leaves each card exactly where the device worked it out", async () => {
      const id = await deck({}, words(2));
      student();
      const [a, b] = (await study.loadQueue({ limit: SRS.prefetch }, AT)).cards;
      const second = later(10 * MIN);
      const third = later(12 * MIN);

      const done = await sync([given(a!.cardId, 3, AT), given(a!.cardId, 3, second), given(b!.cardId, 1, third)], later(3 * HOUR));
      expect(statuses(done)).toEqual(["applied", "applied", "applied"]);
      expect(done.serverNow).toBe(+later(3 * HOUR));
      expect(done.remaining).toBeUndefined();

      expect(await stateOf("s1", a!.cardId)).toMatchObject(review(review(emptyMemory(AT), 3, AT), 3, second));
      expect(await stateOf("s1", b!.cardId)).toMatchObject(review(emptyMemory(third), 1, third));
      expect(await dayRecord("s1", id)).toMatchObject({ newCards: 2, learns: 3, reviews: 0, again: 1, rushed: 0 });
      const { reviewLogs } = await getStore();
      expect(await reviewLogs.count({ studentId: "s1" })).toBe(3);
      expect((await reviewLogs.find({ studentId: "s1" })).map((l) => l.at).sort()).toEqual([AT, second, third].map((t) => t.toISOString()));
    });

    it("counts the work on the day it was done, so a streak survives a night without a connection", async () => {
      const id = await deck({ newPerDay: 12 }, words(12));
      student();
      const { cards } = await study.loadQueue({ limit: SRS.prefetch }, AT);
      const answers = cards.slice(0, 10).map((c, i) => given(c.cardId, 4, later(i * 20_000)));

      await sync(answers, later(DAY)); // the next study day, once there is a connection again
      expect(await dayRecord("s1", id, DAY1)).toMatchObject({ newCards: 10, learns: 10 });
      expect(await dayRecord("s1", id, "2026-03-03")).toBeFalsy();
      expect((await study.getStudyOverview(later(DAY))).streak).toEqual({ days: 1, todayCounts: false });
    });

    it("still counts too-quick answers as rushed, like an answer given online", async () => {
      const id = await deck({}, words(2));
      student();
      const [a, b] = (await study.loadQueue({}, AT)).cards;
      await sync([given(a!.cardId, 3, AT, { durationMs: 400 }), given(b!.cardId, 3, later(MIN), { durationMs: -50 })], later(HOUR));
      expect(await dayRecord("s1", id)).toMatchObject({ learns: 2, rushed: 2, ms: 400 });
    });

    it("counts a list that is sent again once, whatever happened to the reply", async () => {
      const id = await deck({}, words(2));
      student();
      const [a, b] = (await study.loadQueue({}, AT)).cards;
      const answers = [given(a!.cardId, 3, AT), given(a!.cardId, 3, later(10 * MIN)), given(b!.cardId, 4, later(11 * MIN))];

      expect(statuses(await sync(answers, later(HOUR)))).toEqual(["applied", "applied", "applied"]);
      const again = await sync(answers, later(HOUR + 5 * MIN));
      expect(again.results.map((r) => r.key)).toEqual(answers.map((x) => x.key));
      expect(statuses(again)).toEqual(["stale", "duplicate", "duplicate"]); // all final: none has to be sent again

      expect(await dayRecord("s1", id)).toMatchObject({ newCards: 2, learns: 3 });
      const { reviewLogs } = await getStore();
      expect(await reviewLogs.count({ studentId: "s1" })).toBe(3);
    });

    it("counts a list that two tabs send at the same moment once", async () => {
      const id = await deck({}, words(2));
      student();
      const [a, b] = (await study.loadQueue({}, AT)).cards;
      const answers = [given(a!.cardId, 3, AT), given(a!.cardId, 3, later(10 * MIN)), given(b!.cardId, 4, later(11 * MIN))];

      const [x, y] = await Promise.all([sync(answers, later(HOUR)), sync(answers, later(HOUR))]);
      expect([...statuses(x), ...statuses(y)].filter((s) => s === "applied")).toHaveLength(3);
      expect(await dayRecord("s1", id)).toMatchObject({ newCards: 2, learns: 3 });
      expect(await stateOf("s1", a!.cardId)).toMatchObject(review(review(emptyMemory(AT), 3, AT), 3, later(10 * MIN)));
    });

    it("works through a mix of online and offline answers to one card, in order", async () => {
      await deck({}, words(1));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      await rate(a!.cardId, 3, AT); // online: first step
      const answers = [given(a!.cardId, 3, later(10 * MIN)), given(a!.cardId, 1, later(2 * DAY))]; // offline: graduates, then forgotten two days on
      expect(statuses(await sync(answers, later(3 * DAY)))).toEqual(["applied", "applied"]);
      expect(await stateOf("s1", a!.cardId)).toMatchObject({ state: 3, lapses: 1, reps: 3 }); // relearning
    });

    it("refuses an answer to a card that has moved on since, and says why", async () => {
      await deck({}, words(1));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      await rate(a!.cardId, 4, later(5 * MIN)); // on another device, five minutes in, and it was easy

      const early = given(a!.cardId, 3, AT); // given before that: it cannot be put back in order
      const late = given(a!.cardId, 3, later(10 * MIN)); // after it, but the card is not due any more
      expect(statuses(await sync([early, late], later(HOUR)))).toEqual(["stale", "notDue"]);
    });

    it("holds a device to the daily limit of new cards", async () => {
      const id = await deck({ newPerDay: 2 }, words(5));
      const cards = await cardIds(id);
      student();
      await rate(cards[0]!, 3, AT); // online
      const result = await sync([given(cards[1]!, 3, later(MIN)), given(cards[2]!, 3, later(2 * MIN))], later(HOUR));
      expect(statuses(result)).toEqual(["applied", "limit"]);
      expect(await dayRecord("s1", id)).toMatchObject({ newCards: 2 });

      // A new study day has a new allowance.
      expect(statuses(await sync([given(cards[2]!, 3, later(DAY))], later(DAY + HOUR)))).toEqual(["applied"]);
    });

    it("refuses answers for cards the student cannot study, or cannot judge on their own", async () => {
      const open = await deck();
      const typed = await deck({ title: "Typed", answerMode: "type" }, "capital of France | Paris");
      const draft = await deck({ title: "Draft" }, words(1, "d"), false);
      as("teacher2", "teacher");
      const elsewhere = await decks.saveDeck(null, { courseId: "c2", title: "Other", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100 }, AT);
      await fill(elsewhere, words(1, "o"));
      await decks.setDeckStatus(elsewhere, "published", AT);
      const otherCard = (await decks.listCards(elsewhere))[0]!.id;
      const [mine, typedCard, draftCard] = [(await cardIds(open))[0]!, (await cardIds(typed))[0]!, (await cardIds(draft))[0]!];

      student();
      const result = await sync(
        [given(mine, 3, later(1000)), given(typedCard, 3, later(2000)), given(draftCard, 3, later(3000)), given(otherCard, 3, later(4000)), given("no-such-card", 3, later(5000))],
        later(HOUR),
      );
      expect(statuses(result)).toEqual(["applied", "gone", "gone", "gone", "gone"]);
      const { cardStates } = await getStore();
      expect(await cardStates.count({ studentId: "s1" })).toBe(1);
    });

    it("never dates an answer in the future, nor more than a week back", async () => {
      const id = await deck({}, words(2));
      student();
      const [a, b] = (await study.loadQueue({}, AT)).cards;
      const now = later(20 * DAY);
      const result = await sync([given(a!.cardId, 3, AT), given(b!.cardId, 3, later(21 * DAY))], now);
      expect(statuses(result)).toEqual(["applied", "applied"]);

      expect((await stateOf("s1", a!.cardId))!.lastReview).toBe(later(13 * DAY).toISOString()); // a week before the sync
      expect((await stateOf("s1", b!.cardId))!.lastReview).toBe(now.toISOString());
      expect(await dayRecord("s1", id, "2026-03-15")).toMatchObject({ learns: 1 });
      expect(await dayRecord("s1", id, "2026-03-22")).toMatchObject({ learns: 1 });
      expect(await dayRecord("s1", id, DAY1)).toBeFalsy();
    });

    it("keeps the order in which the answers were given, even if the device's clock stepped back", async () => {
      await deck({}, words(1));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      const result = await sync([given(a!.cardId, 3, later(10 * MIN)), given(a!.cardId, 3, later(10 * MIN - 5000))], later(HOUR));
      expect(statuses(result)).toEqual(["applied", "applied"]);
    });

    it("takes nothing from a list that belongs to somebody else, or from somebody who cannot study", async () => {
      const id = await deck({}, words(1));
      const [card] = await cardIds(id);
      student("s1");
      await expect(sync([given(card!, 3, AT)], later(HOUR), "s2")).rejects.toMatchObject({ code: "wrongUser" });
      await expect(sync([given(card!, 3, AT)], later(HOUR), "s2")).rejects.toBeInstanceOf(CardsError);
      const { cardStates } = await getStore();
      expect(await cardStates.count({})).toBe(0);

      mentor();
      await expect(sync([], later(HOUR), "mentor")).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("accepts at most one request's worth, and an empty list is fine", async () => {
      await deck({ newPerDay: 50 }, words(50));
      student();
      const { cards } = await study.loadQueue({ limit: SRS.prefetch }, AT);
      expect(cards).toHaveLength(50);
      expect((await sync([], later(HOUR))).results).toEqual([]);

      const many = Array.from({ length: SRS.syncMax + 20 }, (_, i) => given(cards[i % 50]!.cardId, 3, later(i * 1000)));
      expect((await sync(many, later(DAY))).results).toHaveLength(SRS.syncMax);
    });
  });

  describe("the end of the queue", () => {
    it("clears the day when the answer that emptied the queue is checked and nothing is left", async () => {
      const id = await deck({ newPerDay: 2 }, words(2));
      student();
      const [a, b] = (await study.loadQueue({ limit: SRS.prefetch }, AT)).cards;
      const result = await sync([given(a!.cardId, 4, AT), given(b!.cardId, 4, later(MIN), { last: true })], later(HOUR));

      expect(result.remaining).toEqual({ new: 0, learning: 0, review: 0 });
      expect(result.answeredToday).toBe(2);
      expect(await dayRecord("s1", id)).toMatchObject({ cleared: true });
    });

    it("believes a device only as far as the data does", async () => {
      const id = await deck({ newPerDay: 2 }, words(2));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      const result = await sync([given(a!.cardId, 4, AT, { last: true })], later(HOUR)); // the other card is still waiting

      expect(result.remaining).toEqual({ new: 1, learning: 0, review: 0 });
      expect(await dayRecord("s1", id)).toMatchObject({ cleared: false });
    });

    it("clears each study day the list covers, by what was left on that day", async () => {
      const id = await deck({ newPerDay: 1 }, words(2));
      const [a, b] = await cardIds(id);
      student();
      const result = await sync([given(a!, 4, AT, { last: true }), given(b!, 4, later(DAY), { last: true })], later(2 * DAY));

      expect(statuses(result)).toEqual(["applied", "applied"]);
      expect(await dayRecord("s1", id, DAY1)).toMatchObject({ cleared: true });
      expect(await dayRecord("s1", id, "2026-03-03")).toMatchObject({ cleared: true });
    });

    it("says nothing about what is left unless the device asked", async () => {
      await deck({}, words(2));
      student();
      const [a] = (await study.loadQueue({}, AT)).cards;
      const result = await sync([given(a!.cardId, 3, AT)], later(HOUR));
      expect(result).not.toHaveProperty("remaining");
      expect(result).not.toHaveProperty("answeredToday");
    });
  });

  it("shows the teacher the work of an offline student like any other", async () => {
    const id = await deck({ newPerDay: 12 }, words(12));
    student();
    const { cards } = await study.loadQueue({ limit: SRS.prefetch }, AT);
    await sync(cards.slice(0, 10).map((c, i) => given(c.cardId, 3, later(i * 30_000), { durationMs: 5000 })), later(2 * HOUR));

    teacher();
    const board = await progress.getClassBoard("c1", later(2 * HOUR));
    const row = board.rows.find((r) => r.studentId === "s1")!;
    expect(row).toMatchObject({ answersToday: 10, status: "started" });
    const deckRows = await progress.getDeckProgress(id, later(2 * HOUR));
    expect(deckRows.rows.find((r) => r.studentId === "s1")).toMatchObject({ seen: 10 });
  });
});
