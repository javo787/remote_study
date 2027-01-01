import { beforeEach, describe, expect, it, vi } from "vitest";

// The cookie session is empty in these tests: whoever a request is, it is the Bearer token that says so.
vi.mock("next-auth", () => ({ default: () => ({ handlers: {}, auth: async () => null, signIn: vi.fn(), signOut: vi.fn() }) }));
vi.mock("next-auth/providers/credentials", () => ({ default: (o: unknown) => o }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/server/firebase-admin", () => ({
  verifyFirebaseToken: async (t: string) => (t.startsWith("tok:") ? { uid: t.slice(4), email: `${t.slice(4)}@x.test`, email_verified: true } : null),
  canSendPush: () => false,
}));

import type { NextRequest } from "next/server";
import { POST as cardsRoute } from "@/app/api/mobile/v1/cards/route";
import { POST as libraryRoute } from "@/app/api/mobile/v1/cards/library/route";
import { POST as homeworkRoute } from "@/app/api/mobile/v1/homework/[id]/route";
import { POST as sessionRoute } from "@/app/api/mobile/v1/session/route";
import { GET as syncRoute } from "@/app/api/mobile/v1/sync/route";
import { applyAnswer, mergeLibrary, planDay, requestFor, type LibraryDelta, type StudyLibrary } from "@/lib/srs/library";
import type { OfflineAnswer, QueueResponse, Rating, SyncResponse } from "@/lib/srs/types";
import { actorStore } from "@/server/actor";
import { getCurrentUser } from "@/server/auth";
import { addCards, deleteCard, setDeckStatus, updateCard } from "@/server/dal/decks.dal";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";

const DAY = 86_400_000;
const AT = Date.parse("2026-03-02T09:00:00Z");

type Route = (req: NextRequest, ctx: { params: Promise<never> }) => Promise<Response>;

async function call<T>(route: unknown, token: string | null, body?: unknown, params: Record<string, string> = {}) {
  const req = new Request("https://x.test/api", {
    method: body === undefined ? "GET" : "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }) as NextRequest;
  const res = await (route as Route)(req, { params: Promise.resolve(params as never) });
  return { status: res.status, json: (await res.json().catch(() => null)) as T };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const joined = new Date(AT - DAY).toISOString();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", status: "published", studentsCount: 1, modules: [] } as never);
  for (const [id, role, status] of [["s1", "student", "active"], ["gone", "student", "suspended"], ["teacher", "teacher", "active"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, firebaseUid: id, role, verified: true, status, joinedAt: joined, hue: 0 });
  }
  await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "s1", lessonsDone: 0, enrolledAt: joined });
  await store.decks.insert({ id: "d1", courseId: "c1", title: "Words", status: "published", answerMode: "flip", newPerDay: 4, reviewsPerDay: 100, cardCount: 12, createdBy: "teacher", createdAt: joined, updatedAt: joined });
  for (let i = 1; i <= 12; i++) await store.cards.insert({ id: `k${i}`, deckId: "d1", front: `f${i}`, back: `b${i}`, position: i, createdAt: joined, updatedAt: joined });
  await store.assignments.insert({ id: "a1", courseId: "c1", title: "Essay", dueAt: new Date(AT + 3_600_000).toISOString(), maxScore: 10, status: "open" });
  await store.sessions.insert({ id: "l1", courseId: "c1", title: "Lesson", startsAt: new Date(AT + DAY).toISOString(), durationMin: 60, status: "scheduled", meetingUrl: "https://meet.google.com/secret" } as never);
});

describe("who gets in", () => {
  it("needs a valid token of a student who is not suspended", async () => {
    expect((await call(syncRoute, null)).status).toBe(401);
    expect((await call(syncRoute, "rubbish")).status).toBe(401);
    expect((await call(syncRoute, "tok:nobody")).status).toBe(401);
    expect(await call(syncRoute, "tok:gone")).toMatchObject({ status: 403, json: { code: "suspended" } });
    expect(await call(syncRoute, "tok:teacher")).toMatchObject({ status: 403, json: { code: "notStudent" } });
    expect((await call(syncRoute, "tok:s1")).status).toBe(200);
  });

  it("leaves nobody signed in after the request", async () => {
    await call(syncRoute, "tok:s1");
    expect(await getCurrentUser()).toBeNull();
  });

  it("keeps simultaneous requests apart", async () => {
    const [mine, theirs] = await Promise.all([call(syncRoute, "tok:s1"), call(syncRoute, "tok:teacher")]);
    expect([mine.status, theirs.status]).toEqual([200, 403]);
  });

  it("never gives a student the meeting link", async () => {
    const { json } = await call(syncRoute, "tok:s1");
    expect(JSON.stringify(json)).toContain("Lesson");
    expect(JSON.stringify(json)).not.toContain("meet.google.com");
  });
});

describe("signing in", () => {
  it("finds a registered student, also by the verified email of an account not yet linked", async () => {
    expect(await call(sessionRoute, "tok:s1", {})).toMatchObject({ status: 200, json: { user: { id: "s1" } } });
    await (await getStore()).users.insert({ id: "u2", name: "u2", email: "other@x.test", role: "student", verified: false, status: "active", joinedAt: new Date(AT).toISOString(), hue: 0 });
    expect(await call(sessionRoute, "tok:other", {})).toMatchObject({ status: 200, json: { user: { id: "u2" } } });
  });

  it("does not register anybody", async () => {
    const { users } = await getStore();
    const before = await users.count({});
    expect(await call(sessionRoute, "tok:stranger", {})).toMatchObject({ status: 403, json: { code: "noAccount" } });
    expect(await users.count({})).toBe(before);
  });
});

describe("cards offline for days", () => {
  const library = async () => (await call<StudyLibrary>(libraryRoute, "tok:s1", {})).json;
  const queue = async () => (await call<QueueResponse>(cardsRoute, "tok:s1", { op: "queue", limit: 300 })).json;
  const shape = (cards: QueueResponse["cards"]) => cards.map((c) => [c.cardId, c.kind]);

  it("plans the same queue as the server, on the first day and on later ones after syncing", async () => {
    const device = await library();
    expect(shape(planDay(device, AT).cards)).toEqual(shape((await queue()).cards));

    const given: OfflineAnswer[] = [];
    const ratings: Rating[] = [1, 3, 4, 2];
    let at = AT;
    for (const [i, card] of planDay(device, AT).cards.entries()) {
      const answer = { key: `k-${i}`, cardId: card.cardId, rating: ratings[i]!, durationMs: 4000, at: (at += 5000) };
      applyAnswer(device, answer);
      given.push(answer);
    }
    vi.setSystemTime(at + 1000);
    const synced = await call<SyncResponse>(cardsRoute, "tok:s1", { op: "sync", uid: "s1", answers: given });
    expect(synced.json.results.map((r) => r.status)).toEqual(["applied", "applied", "applied", "applied"]);

    for (const later of [at + 30 * 60_000, AT + DAY, AT + 4 * DAY]) {
      vi.setSystemTime(later);
      const server = await queue();
      expect(shape(planDay(device, later).cards)).toEqual(shape(server.cards));
      expect(planDay(device, later).answeredToday).toBe(server.answeredToday);
      expect((await library()).decks[0]!.states).toEqual(device.decks[0]!.states);
    }
  });
});

describe("only what changed comes down", () => {
  const ask = async (stored: StudyLibrary | null) => (await call<LibraryDelta>(libraryRoute, "tok:s1", requestFor(stored))).json;
  const asTeacher = <T>(work: () => Promise<T>) => actorStore.run({ id: "teacher", name: "teacher", email: "teacher@x.test", role: "teacher", hue: 0 }, work);
  const minutes = (n: number) => vi.setSystemTime(Date.now() + n * 60_000);
  const answerOnWeb = (cardId: string) => call(cardsRoute, "tok:s1", { op: "sync", uid: "s1", answers: [{ key: `web-${cardId}`, cardId, rating: 4, durationMs: 4000, at: Date.now() }] });

  it("sends nothing of a deck that has not changed", async () => {
    const stored = mergeLibrary(null, await ask(null))!;
    minutes(5);
    const delta = await ask(stored);
    expect(delta.decks).toHaveLength(1);
    expect(delta.decks[0]).toMatchObject({ cards: [], states: {} });
    expect(delta.decks[0]).not.toHaveProperty("order");
    expect(mergeLibrary(stored, delta)!.decks).toEqual(stored.decks);
  });

  it("keeps the device the same as a fresh download through edits, new and deleted cards and answers elsewhere", async () => {
    let stored = mergeLibrary(null, await ask(null))!;
    const changes: Array<[() => Promise<unknown>, { cards: number; states: number }]> = [
      [() => asTeacher(() => updateCard("d1", "k2", { front: "fixed", back: "b2" })), { cards: 1, states: 0 }],
      [() => asTeacher(() => addCards("d1", [{ front: "new", back: "card" }])), { cards: 1, states: 0 }],
      [() => answerOnWeb("k1"), { cards: 0, states: 1 }],
      [() => asTeacher(() => deleteCard("d1", "k3")), { cards: 0, states: 0 }],
    ];
    for (const [change, sent] of changes) {
      minutes(5);
      await change();
      minutes(5);
      const delta = await ask(stored);
      expect({ cards: delta.decks[0]!.cards.length, states: Object.keys(delta.decks[0]!.states).length }).toEqual(sent);
      stored = mergeLibrary(stored, delta)!;
      expect(stored.decks).toEqual((await ask(null)).decks.map(({ order: _, ...deck }) => deck));
    }
    expect(stored.decks[0]!.cards.map((c) => c.front).slice(0, 3)).toEqual(["f1", "fixed", "f4"]);
  });

  it("drops a deck the teacher takes back, and sends it whole when it returns", async () => {
    let stored = mergeLibrary(null, await ask(null))!;
    minutes(5);
    await asTeacher(() => setDeckStatus("d1", "draft"));
    stored = mergeLibrary(stored, await ask(stored))!;
    expect(stored.decks).toEqual([]);
    await asTeacher(() => setDeckStatus("d1", "published"));
    minutes(5);
    expect(mergeLibrary(stored, await ask(stored))!.decks[0]!.cards).toHaveLength(12);
  });
});

describe("homework", () => {
  it("is not turned into late work by a retry after the deadline", async () => {
    const work = { answer: "Done", link: "", images: [] };
    const first = await call<{ submittedAt: string; late: boolean }>(homeworkRoute, "tok:s1", work, { id: "a1" });
    expect(first).toMatchObject({ status: 200, json: { status: "submitted", late: false } });
    vi.setSystemTime(AT + 2 * 3_600_000);
    const again = await call<{ submittedAt: string; late: boolean }>(homeworkRoute, "tok:s1", work, { id: "a1" });
    expect(again.json).toMatchObject({ late: false, submittedAt: first.json.submittedAt });
  });

  it("says why work is refused", async () => {
    expect(await call(homeworkRoute, "tok:s1", { answer: "" }, { id: "a1" })).toMatchObject({ status: 409, json: { code: "empty" } });
    expect((await call(homeworkRoute, "tok:s1", { answer: "x" }, { id: "nope" })).status).toBe(404);
  });
});
