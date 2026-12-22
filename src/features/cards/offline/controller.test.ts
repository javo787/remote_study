import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCards } from "@/lib/cards/import";
import { emptyMemory, review } from "@/lib/srs/scheduler";
import { SRS, type Rating } from "@/lib/srs/types";
import type { CardsRequest } from "@/lib/srs/wire";
import type { Role } from "@/types";

// The controller talks to the real route and the real data layer here: what a student's phone does, end to end, with no
// browser. Only the network is replaced (it can be switched off), and who is signed in.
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
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

import { POST } from "@/app/api/cards/route";
import * as decks from "@/server/dal/decks.dal";
import * as progress from "@/server/dal/progress.dal";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { Offline, type Post } from "./api";
import { StudyController, type Deps, type Timer } from "./controller";
import { MemoryStore } from "./memory-store";
import type { LocalMeta } from "./types";

const MIN = 60_000;
const AT = new Date("2026-03-02T09:00:00Z");
const DAY1 = "2026-03-02";

const as = (id: string, role: Role) => void (current = { id, role, name: id, email: `${id}@x.test`, hue: 0 });
const teacher = () => as("teacher", "teacher");
const student = (id = "s1") => as(id, "student");

const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** The network: it can be cut, it can answer with a status of its own, and the device's clock can be wrong. */
const net = { online: true, status: null as number | null, offset: 0, sent: [] as CardsRequest[] };
const post: Post = async (body) => {
  if (!net.online) throw new Offline();
  net.sent.push(body);
  if (net.status !== null) return { status: net.status, json: null };
  const res = await POST(new NextRequest("http://localhost/api/cards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json().catch(() => null) };
};

/** Sends planned for later are kept here, and run when the test says so. */
let timers: Array<{ run: () => void; live: boolean; ms: number }> = [];
const timer: Timer = {
  set: (run, ms) => {
    const t = { run, live: true, ms };
    timers.push(t);
    return t;
  },
  clear: (handle) => void ((handle as { live: boolean }).live = false),
};
const fire = () => {
  const due = timers.filter((t) => t.live);
  timers = [];
  for (const t of due) t.run();
};

let counter = 0;
let hint: string | null = null;
const controllers: StudyController[] = [];

function make(over: Partial<Deps> = {}): StudyController {
  const c = new StudyController({
    store: new MemoryStore(),
    post,
    now: () => Date.now() + net.offset,
    uidHint: () => hint,
    remember: (uid) => void (hint = uid),
    key: () => `k${++counter}`,
    timer,
    ...over,
  });
  controllers.push(c);
  return c;
}

const snap = (c: StudyController) => c.getSnapshot();
const settled = (c: StudyController) => vi.waitFor(() => expect(snap(c)).toMatchObject({ syncing: false, loadingMore: false }));
/** Waits until the server has everything, letting the sends the controller planned for later run as they come due. */
const synced = (c: StudyController) =>
  vi.waitFor(() => {
    fire();
    expect(snap(c)).toMatchObject({ pending: 0, syncing: false, loadingMore: false });
  });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const joined = AT.toISOString();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["teacher", "teacher"], ["mentor", "mentor"], ["s1", "student"], ["s2", "student"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: joined, hue: 0 });
  }
  for (const [id, studentId] of [["e1", "s1"], ["e2", "s2"]] as const) await store.enrollments.insert({ id, courseId: "c1", studentId, lessonsDone: 0, enrolledAt: joined });
  net.online = true;
  net.status = null;
  net.offset = 0;
  net.sent = [];
  timers = [];
  hint = null;
});

afterEach(() => {
  for (const c of controllers.splice(0)) c.stop();
  vi.useRealTimers();
});

const words = (count: number, prefix = "w") => Array.from({ length: count }, (_, i) => `${prefix}${i + 1} | answer ${i + 1}`).join("\n");

async function deck(over: Partial<decks.DeckInput> = {}, source = words(6)): Promise<string> {
  teacher();
  const id = await decks.saveDeck(null, { courseId: "c1", title: "Words", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100, ...over }, AT);
  // The way every deck manager adds cards; importing a list is for senior teachers and admins.
  await decks.addCards(id, parseCards(source).cards, AT);
  await decks.setDeckStatus(id, "published", AT);
  return id;
}

async function server(studentId: string) {
  const { cardStates, studyDays } = await getStore();
  return { cards: await cardStates.find({ studentId }), days: await studyDays.find({ studentId }) };
}

/** Rates the card on the screen, the way a student does: look at it for a while, then press a button. */
function answer(c: StudyController, rating: Rating, seconds = 5) {
  const card = snap(c).card;
  advance(seconds * 1000);
  const at = Date.now();
  c.rate(rating, seconds * 1000);
  return { card, at };
}

describe("starting", () => {
  it("takes today's cards from the server and remembers whose they are", async () => {
    await deck({}, words(3));
    student();
    const c = make();
    await c.start();

    expect(snap(c)).toMatchObject({ phase: "ready", uid: "s1", fromDevice: false, online: true, pending: 0, signedOut: false, goal: SRS.streakMinAnswers, more: false });
    expect(snap(c).counts).toEqual({ new: 3, learning: 0, review: 0 });
    expect(snap(c).card).toMatchObject({ front: "w1", mode: "flip", kind: "new" });
    expect(hint).toBe("s1");
  });

  it("says so when the student has nothing to study today", async () => {
    student();
    const c = make();
    await c.start();
    expect(snap(c)).toMatchObject({ phase: "done", card: null, counts: { new: 0, learning: 0, review: 0 } });
  });

  it("is safe to start twice", async () => {
    await deck();
    student();
    const c = make();
    await Promise.all([c.start(), c.start()]);
    expect(net.sent.filter((m) => m.op === "queue")).toHaveLength(1);
  });

  it("says when the account may not study", async () => {
    await deck();
    as("mentor", "mentor");
    const c = make();
    await c.start();
    expect(snap(c).phase).toBe("forbidden");
  });
});

describe("studying without a connection", () => {
  it("lets the student answer as usual, and sends everything once there is a connection", async () => {
    await deck({}, words(4));
    student();
    const c = make();
    await c.start();

    net.online = false;
    const first = answer(c, 4);
    expect(snap(c)).toMatchObject({ card: { front: "w2" }, pending: 1, answered: 1 });
    answer(c, 3);
    answer(c, 4);
    expect(snap(c)).toMatchObject({ pending: 3, answered: 3, card: { front: "w4" } });

    expect(await c.flushNow()).toEqual({ ok: false, reason: "offline" });
    expect(snap(c)).toMatchObject({ online: false, pending: 3 });
    expect((await server("s1")).cards).toHaveLength(0); // the server knows nothing yet
    expect(first.card).toMatchObject({ front: "w1" });

    net.online = true;
    c.resume();
    await synced(c);
    expect(snap(c)).toMatchObject({ online: true, pending: 0 });
    const done = await server("s1");
    expect(done.cards).toHaveLength(3);
    expect(done.days).toHaveLength(1);
    expect(done.days[0]).toMatchObject({ day: DAY1, newCards: 3, learns: 3 });
  });

  it("leaves each card exactly where the server would have put it, step by step", async () => {
    await deck({}, words(3));
    student();
    const c = make();
    await c.start();
    net.online = false;

    const one = answer(c, 3, 0); // card 1: the first learning step
    const two = answer(c, 1, 5); // card 2: forgotten at once
    const three = answer(c, 4, 5); // card 3: easy
    advance(10 * MIN);
    c.tick();
    // The forgotten card has waited longest, so it comes first; its second step, then card 1's.
    const two2 = answer(c, 3, 5);
    const one2 = answer(c, 3, 5);
    expect([two2.card, one2.card]).toEqual([expect.objectContaining({ front: "w2", kind: "learning" }), expect.objectContaining({ front: "w1", kind: "learning" })]);

    net.online = true;
    c.resume();
    await synced(c);

    const states = new Map((await server("s1")).cards.map((st) => [st.cardId, st]));
    const at = (t: number) => new Date(t);
    const expectations = [
      [one.card!.cardId, review(review(emptyMemory(at(one.at)), 3, at(one.at)), 3, at(one2.at))],
      [two.card!.cardId, review(review(emptyMemory(at(two.at)), 1, at(two.at)), 3, at(two2.at))],
      [three.card!.cardId, review(emptyMemory(at(three.at)), 4, at(three.at))],
    ] as const;
    // The same FSRS on the same times: nothing to reconcile.
    for (const [cardId, expected] of expectations) {
      expect(states.get(cardId)).toMatchObject({
        state: expected.state,
        due: expected.due,
        stability: expected.stability,
        difficulty: expected.difficulty,
        reps: expected.reps,
        lapses: expected.lapses,
        lastReview: expected.lastReview,
      });
    }
  });

  it("brings a forgotten card back within the session, even with no connection", async () => {
    await deck({}, words(1));
    student();
    const c = make();
    await c.start();
    net.online = false;

    answer(c, 1);
    // The only card is on a one-minute step: it is offered at once rather than leaving the screen empty.
    expect(snap(c)).toMatchObject({ card: { kind: "learning" }, counts: { new: 0, learning: 1, review: 0 } });
    answer(c, 4);
    expect(snap(c)).toMatchObject({ card: null, phase: "done", pending: 2 });
  });

  it("keeps working after the page is closed and opened again with no connection", async () => {
    await deck({}, words(4));
    student();
    const store = new MemoryStore();
    const first = make({ store });
    await first.start();
    net.online = false;
    answer(first, 3);
    answer(first, 4);
    await vi.waitFor(async () => expect((await store.load("s1")).pending).toBe(2));
    first.stop();

    // A new page: the device remembers who it was, and has the cards.
    const second = make({ store });
    await second.start();
    expect(snap(second)).toMatchObject({ phase: "ready", fromDevice: true, online: false, pending: 2, card: { front: "w3" } });
    expect(snap(second).counts).toEqual({ new: 2, learning: 1, review: 0 });

    answer(second, 4);
    net.online = true;
    second.resume();
    await synced(second);
    expect((await server("s1")).cards).toHaveLength(3);
  });

  it("cannot start with no connection the first time, and starts when there is one", async () => {
    await deck();
    student();
    net.online = false;
    const c = make();
    await c.start();
    expect(snap(c)).toMatchObject({ phase: "needsInternet", card: null });

    net.online = true;
    await c.restart();
    expect(snap(c).phase).toBe("ready");
  });

  it("counts the work on the day it was done, and the teacher sees it", async () => {
    const id = await deck({ newPerDay: 12 }, words(12));
    student();
    const c = make();
    await c.start();
    net.online = false;
    for (let i = 0; i < 10; i++) answer(c, 4);
    expect(snap(c)).toMatchObject({ answered: 10, pending: 10 });

    advance(24 * 60 * MIN); // reaches the next study day before there is a connection again
    net.online = true;
    c.resume();
    await synced(c);

    expect((await server("s1")).days).toEqual([expect.objectContaining({ day: DAY1, newCards: 10, learns: 10 })]);
    teacher();
    const board = await progress.getClassBoard("c1", new Date());
    expect(board.rows.find((r) => r.studentId === "s1")).toMatchObject({ seen: 10 });
    expect((await progress.getDeckProgress(id, new Date())).rows.find((r) => r.studentId === "s1")).toMatchObject({ seen: 10 });
  });
});

describe("the end of the queue", () => {
  it("clears the day once the queue is empty and the server has been told", async () => {
    const id = await deck({}, words(2));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    answer(c, 4);
    expect(snap(c).phase).toBe("done");
    await synced(c);
    const { studyDays } = await getStore();
    expect(await studyDays.findOne({ id: `s1:${id}:${DAY1}` })).toMatchObject({ cleared: true });
  });

  it("does not claim a finished queue while something is left", async () => {
    await deck({}, words(2));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    const sent = (await (async () => { await synced(c); return net.sent.filter((m) => m.op === "sync"); })()) as Array<Extract<CardsRequest, { op: "sync" }>>;
    expect(sent.flatMap((m) => m.answers).some((a) => a.last)).toBe(false);
  });
});

describe("loading more", () => {
  const small = (prefetch: number, batch: number) => {
    const was = { prefetch: SRS.prefetch, batch: SRS.batch };
    Object.assign(SRS, { prefetch, batch });
    return () => void Object.assign(SRS, was);
  };

  it("fetches the next part before the student reaches the end, without sending a card twice", async () => {
    const restore = small(5, 2);
    try {
      await deck({ newPerDay: 12 }, words(12));
      student();
      const c = make();
      await c.start();
      expect(snap(c)).toMatchObject({ more: true, counts: { new: 5 } });

      const seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        await vi.waitFor(() => expect(snap(c).card).not.toBeNull());
        seen.push(snap(c).card!.cardId);
        answer(c, 4);
        await settled(c);
      }
      await synced(c);
      expect(new Set(seen).size).toBe(12);
      expect(snap(c)).toMatchObject({ phase: "done", more: false });
      expect((await server("s1")).cards).toHaveLength(12);
    } finally {
      restore();
    }
  });

  it("waits for the connection when the downloaded cards run out, and goes on when it is back", async () => {
    const restore = small(3, 1);
    try {
      await deck({ newPerDay: 8 }, words(8));
      student();
      const c = make();
      await c.start();
      net.online = false;
      for (let i = 0; i < 3; i++) answer(c, 4);
      await settled(c);
      expect(snap(c)).toMatchObject({ phase: "done", card: null, more: true, pending: 3 });

      net.online = true;
      c.resume();
      await vi.waitFor(() => expect(snap(c)).toMatchObject({ phase: "ready", pending: 0 }));
      expect(snap(c).card).toMatchObject({ front: "w4" });
    } finally {
      restore();
    }
  });
});

describe("typed decks", () => {
  it("are judged by the server, and need the connection", async () => {
    await deck({ answerMode: "type" }, "capital of France | Paris\ncapital of Italy | Rome");
    student();
    const c = make();
    await c.start();
    expect(snap(c).card).toMatchObject({ mode: "type", front: "capital of France" });
    expect(snap(c).card!.back).toBeUndefined();

    net.online = false;
    expect(await c.typed("Paris", 5000)).toEqual({ ok: false, reason: "offline" });
    expect(snap(c).card).toMatchObject({ front: "capital of France" }); // still there: nothing was lost
    c.rate(3, 4000); // a typed card cannot be rated by hand
    expect(snap(c).pending).toBe(0);

    net.online = true;
    advance(5000);
    expect(await c.typed("  paris ", 5000)).toEqual({ ok: true, correct: true, expected: "Paris" });
    expect(snap(c)).toMatchObject({ card: { front: "capital of Italy" }, answered: 1, pending: 0 });

    advance(5000);
    expect(await c.typed("Milan", 5000)).toMatchObject({ ok: true, correct: false, expected: "Rome" });
    // A wrong answer comes back in a minute.
    expect(snap(c).card).toMatchObject({ front: "capital of Italy", kind: "learning" });
  });

  it("can be put aside when there is no connection, and stay due", async () => {
    await deck({ answerMode: "type" }, "a | b\nc | d");
    student();
    const c = make();
    await c.start();
    net.online = false;
    c.skip();
    c.skip();
    expect(snap(c)).toMatchObject({ phase: "done", skipped: 2 });

    net.online = true;
    const again = make();
    await again.start();
    expect(snap(again).counts.new).toBe(2); // still due on the server
  });

  it("sends the same key when a typed answer is tried again after a lost reply", async () => {
    await deck({ answerMode: "type" }, "a | b\nc | d");
    student();
    const c = make();
    await c.start();
    net.online = false;
    await c.typed("x", 4000);
    net.online = true;
    await c.typed("x", 4000);
    const typed = net.sent.filter((m): m is Extract<CardsRequest, { op: "typed" }> => m.op === "typed");
    expect(typed).toHaveLength(1); // the first never left the device
    expect(typed[0]!.key).toBeTruthy();
  });
});

describe("the device's clock", () => {
  it("is measured against the server's, so a wrong clock changes nothing", async () => {
    await deck({}, words(1));
    student();
    net.offset = 3 * 60 * MIN; // three hours fast
    const c = make();
    await c.start();
    net.online = false;
    answer(c, 3);
    net.online = true;
    c.resume();
    await synced(c);
    const [state] = (await server("s1")).cards;
    expect(Date.parse(state!.lastReview!)).toBeLessThanOrEqual(Date.now());
    expect(Date.parse(state!.lastReview!)).toBeGreaterThan(+AT);
  });
});

describe("sending", () => {
  it("never sends the same answer in two requests at once", async () => {
    await deck({}, words(3));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    answer(c, 4);
    await Promise.all([c.flush(), c.flush(), c.flush()]);
    const answers = net.sent.filter((m) => m.op === "sync").flatMap((m) => (m.op === "sync" ? m.answers.map((a) => a.key) : []));
    expect(new Set(answers).size).toBe(answers.length);
  });

  it("tries again after a failure, a little later each time, and is not discouraged by a good moment", async () => {
    await deck({}, words(2));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    net.status = 503;
    fire(); // the send planned after the answer runs, and fails
    await settled(c);
    expect(timers.filter((t) => t.live).map((t) => t.ms)).toEqual([5000]);
    fire();
    await settled(c);
    expect(timers.filter((t) => t.live).map((t) => t.ms)).toEqual([15_000]);
    fire();
    await settled(c);
    expect(timers.filter((t) => t.live).map((t) => t.ms)).toEqual([45_000]);

    net.status = null;
    await synced(c);
    expect(snap(c)).toMatchObject({ pending: 0, online: true });
    expect(timers.filter((t) => t.live)).toEqual([]);
  });

  it("keeps the answers when the session has ended, and tells the screen", async () => {
    await deck({}, words(3));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    net.status = 401;
    expect(await c.flushNow()).toEqual({ ok: false, reason: "signedOut" });
    expect(snap(c)).toMatchObject({ signedOut: true, pending: 1 });

    net.status = null;
    c.resume();
    await synced(c);
    expect(snap(c)).toMatchObject({ signedOut: false, pending: 0 });
  });

  it("lets go of answers the server will not take, and sends the rest", async () => {
    await deck({}, words(3));
    student();
    const store = new MemoryStore();
    const c = make({ store });
    await c.start();
    answer(c, 4);
    await vi.waitFor(async () => expect((await store.load("s1")).pending).toBe(1));
    // Something that cannot have come from this app (a rating of 9) gets into the outbox between two good answers.
    const meta = (await store.load("s1")).meta as LocalMeta;
    await store.commit("s1", { entry: { key: "bad", cardId: "x", rating: 9 as never, durationMs: 1, at: Date.now() }, cardId: "x", back: null, meta });
    answer(c, 4);

    expect(await c.flushNow()).toEqual({ ok: true });
    expect(snap(c).pending).toBe(0);
    expect((await server("s1")).cards).toHaveLength(2);
  });

  it("hands over what the page gave when the tab closes, and the server counts it once even if it is sent again", async () => {
    await deck({}, words(3));
    student();
    const c = make();
    await c.start();
    answer(c, 4);
    answer(c, 3);
    c.beacon();
    await vi.waitFor(async () => expect((await server("s1")).cards).toHaveLength(2));
    await c.flushNow(); // the page was not closed after all: the same answers go again
    const { studyDays } = await getStore();
    expect(await studyDays.findOne({ id: `s1:${(await server("s1")).days[0]!.deckId}:${DAY1}` })).toMatchObject({ learns: 2, newCards: 2 });
  });

  it("refuses answers when the device holds them for someone else, and keeps them for that someone", async () => {
    await deck({}, words(3));
    student("s1");
    const store = new MemoryStore();
    hint = null;
    const first = make({ store });
    await first.start();
    net.online = false;
    answer(first, 4);
    await vi.waitFor(async () => expect((await store.load("s1")).pending).toBe(1));
    first.stop();

    // The next student signs in on the same device (it still remembers s1), and the connection is back.
    net.online = true;
    student("s2");
    const second = make({ store });
    await second.start();
    expect(snap(second)).toMatchObject({ phase: "ready", uid: "s2", fromDevice: false, otherAccount: false, counts: { new: 3 } });
    expect(await store.owners()).toEqual(["s1"]); // s1's answer is still waiting for s1
    expect((await server("s2")).cards).toHaveLength(0);
    expect((await server("s1")).cards).toHaveLength(0);

    // s1 comes back later.
    student("s1");
    hint = "s1";
    const third = make({ store });
    await third.start();
    await synced(third);
    expect((await server("s1")).cards).toHaveLength(1);
    expect(await store.owners()).toEqual([]);
  });
});
