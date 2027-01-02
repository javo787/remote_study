import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-auth", () => ({ default: () => ({ handlers: {}, auth: async () => null, signIn: vi.fn(), signOut: vi.fn() }) }));
vi.mock("next-auth/providers/credentials", () => ({ default: (o: unknown) => o }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/server/firebase-admin", () => ({ verifyFirebaseToken: async (t: string) => ({ uid: t }), canSendPush: () => false }));

import type { NextRequest } from "next/server";
import type { MobileSnapshot } from "@/lib/mobile";
import type { LibraryDelta, StudyLibrary } from "@/lib/srs/library";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { POST as cardsRoute } from "@/app/api/mobile/v1/cards/route";
import { POST as libraryRoute } from "@/app/api/mobile/v1/cards/library/route";
import { POST as homeworkRoute } from "@/app/api/mobile/v1/homework/[id]/route";
import { POST as photoRoute } from "@/app/api/mobile/v1/homework/photo/route";
import { POST as avatarRoute } from "@/app/api/mobile/v1/profile/photo/route";
import { POST as profileRoute } from "@/app/api/mobile/v1/profile/route";
import { GET as syncRoute } from "@/app/api/mobile/v1/sync/route";
import { createApi, Offline } from "../src/core/api";
import { readDraft, type Draft, type Files } from "../src/core/homework";
import { keys, MemoryStorage } from "../src/core/storage";
import { answerCard, loadLibrary, nextTurn, unsentAnswers } from "../src/core/study";
import { saveProfile, uploadAvatar } from "../src/core/profile";
import { pushAll, syncAll } from "../src/core/sync";

const AT = Date.parse("2026-03-02T09:00:00Z");
const DAY = 86_400_000;

type Route = (req: NextRequest, ctx: { params: Promise<never> }) => Promise<Response>;

let online = true;
/** Calls the real route handlers instead of the network. */
const server: typeof fetch = async (input, init) => {
  if (!online) throw new TypeError("Network request failed");
  const path = new URL(String(input)).pathname.replace("/api/mobile/v1", "");
  const homework = /^\/homework\/(?!photo$)(.+)$/.exec(path)?.[1];
  const route = homework
    ? homeworkRoute
    : { "/cards": cardsRoute, "/cards/library": libraryRoute, "/sync": syncRoute, "/homework/photo": photoRoute, "/profile": profileRoute, "/profile/photo": avatarRoute }[path];
  return (route as Route)(new Request(String(input), init) as NextRequest, { params: Promise.resolve({ id: homework } as never) });
};

let storage: MemoryStorage;
const uploads: string[] = [];
const discarded: string[] = [];
const files: Files = { upload: async (uri) => void uploads.push(uri), discard: (uri) => void discarded.push(uri) };
const api = createApi({ base: "https://x.test", token: async () => "s1", fetch: server });
const sync = () => syncAll({ storage, uid: "s1", api, files });

let n = 0;
/** The student studies until nothing is left, `seconds` apart. */
async function study(seconds = 5) {
  const library = (await loadLibrary(storage, "s1"))!;
  const seen: string[] = [];
  for (let turn = nextTurn(library, Date.now()); turn.card; turn = nextTurn(library, Date.now())) {
    vi.setSystemTime(Date.now() + seconds * 1000);
    await answerCard(storage, "s1", library, { cardId: turn.card.cardId, rating: 4, durationMs: 4000, key: `key-${++n}`, deviceNow: Date.now() });
    seen.push(turn.card.cardId);
    if (seen.length > 50) throw new Error("the queue does not end");
  }
  return seen;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
  vi.stubEnv("CLOUDINARY_URL", "cloudinary://key:secret@demo");
  online = true;
  storage = new MemoryStorage();
  uploads.length = discarded.length = 0;
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const joined = new Date(AT - DAY).toISOString();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", status: "published", studentsCount: 1, modules: [] } as never);
  await store.users.insert({ id: "s1", name: "s1", email: "s1@x.test", firebaseUid: "s1", role: "student", verified: true, status: "active", joinedAt: joined, hue: 0 });
  await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "s1", lessonsDone: 0, enrolledAt: joined });
  await store.decks.insert({ id: "d1", courseId: "c1", title: "Words", status: "published", answerMode: "flip", newPerDay: 3, reviewsPerDay: 100, cardCount: 12, createdBy: "teacher", createdAt: joined, updatedAt: joined });
  for (let i = 1; i <= 12; i++) await store.cards.insert({ id: `k${i}`, deckId: "d1", front: `f${i}`, back: `b${i}`, position: i, createdAt: joined, updatedAt: joined });
  await store.assignments.insert({ id: "a1", courseId: "c1", title: "Essay", dueAt: new Date(AT + 7 * DAY).toISOString(), maxScore: 10, status: "open" });
});

describe("a week without internet", () => {
  it("studies day after day and the server counts every answer", async () => {
    await sync();
    online = false;
    expect(await study()).toEqual(["k1", "k2", "k3"]);
    vi.setSystemTime(AT + DAY);
    expect(await study()).toEqual(["k4", "k5", "k6"]);
    vi.setSystemTime(AT + 2 * DAY);
    expect(await study()).toEqual(["k7", "k8", "k9"]);
    await expect(sync()).rejects.toBeInstanceOf(Offline);
    expect(await unsentAnswers(storage, "s1")).toHaveLength(9);

    online = true;
    await sync();
    const store = await getStore();
    expect(await store.cardStates.count({ studentId: "s1" })).toBe(9);
    const days = await store.studyDays.find({ studentId: "s1" });
    expect(days.map((d) => [d.day, d.newCards, d.cleared]).sort()).toEqual([
      ["2026-03-02", 3, true],
      ["2026-03-03", 3, true],
      ["2026-03-04", 3, true],
    ]);
    expect(await storage.list(keys.answers("s1"))).toEqual([]);
    expect(nextTurn((await loadLibrary(storage, "s1"))!, Date.now()).card).toBeNull();
  });

  it("keeps the answers applied when they were sent but the new library did not arrive", async () => {
    await sync();
    await study();
    let calls = 0;
    const flaky: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/cards/library") && ++calls === 1) throw new TypeError("dropped");
      return server(input, init);
    };
    await expect(syncAll({ storage, uid: "s1", api: createApi({ base: "https://x.test", token: async () => "s1", fetch: flaky }), files })).rejects.toBeInstanceOf(Offline);
    expect(await unsentAnswers(storage, "s1")).toEqual([]);
    expect(nextTurn((await loadLibrary(storage, "s1"))!, Date.now()).card).toBeNull();
    await sync();
    expect(await storage.list(keys.answers("s1"))).toEqual([]);
  });
});

describe("traffic", () => {
  let paths: string[];
  let deltas: LibraryDelta[];
  const watched: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname.replace("/api/mobile/v1", "");
    paths.push(path);
    const res = await server(input, init);
    if (path === "/cards/library") deltas.push((await res.clone().json()) as LibraryDelta);
    return res;
  };
  const deps = () => ({ storage, uid: "s1", api: createApi({ base: "https://x.test", token: async () => "s1", fetch: watched }), files });
  const sent = () => deltas.at(-1)!.decks.map((d) => ({ cards: d.cards.length, states: Object.keys(d.states).length }));

  beforeEach(() => {
    paths = [];
    deltas = [];
  });

  it("downloads the cards once, then only what changed", async () => {
    await syncAll(deps());
    expect(sent()).toEqual([{ cards: 12, states: 0 }]);
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await study();
    await syncAll(deps());
    expect(sent()).toEqual([{ cards: 0, states: 3 }]);
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await syncAll(deps());
    // The server looks back 30 seconds past the last sync, in case a write was still on its way: these come once more.
    expect(sent()).toEqual([{ cards: 0, states: 3 }]);
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await syncAll(deps());
    expect(sent()).toEqual([{ cards: 0, states: 0 }]);
    expect(nextTurn((await loadLibrary(storage, "s1"))!, Date.now()).card).toBeNull();
  });

  it("sends answers without fetching anything, and asks nothing when there is nothing to send", async () => {
    await syncAll(deps());
    await study();
    paths = [];
    expect(await pushAll(deps())).toEqual({ answers: 3, homework: 0 });
    expect(paths).toEqual(["/cards"]);
    paths = [];
    expect(await pushAll(deps())).toEqual({ answers: 0, homework: 0 });
    expect(paths).toEqual([]);
    // What was sent stays applied until the server's own copy arrives.
    expect(nextTurn((await loadLibrary(storage, "s1"))!, Date.now()).card).toBeNull();
  });

  it("takes everything again when the stored cards do not fit the changes", async () => {
    await syncAll(deps());
    const stored = (await storage.read<StudyLibrary>(keys.library("s1")))!;
    stored.decks[0]!.cards.splice(4, 1);
    stored.decks[0]!.version = "damaged";
    await storage.write(keys.library("s1"), stored);
    deltas = [];
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await syncAll(deps());
    expect(deltas).toHaveLength(2);
    expect((await storage.read<StudyLibrary>(keys.library("s1")))!.decks[0]!.cards).toHaveLength(12);
  });
});

describe("profile", () => {
  const deps = () => ({ storage, uid: "s1", api, files });
  const kept = async () => (await storage.read<MobileSnapshot>(keys.snapshot("s1")))!.user;

  it("shows a change at once, also after the next sync", async () => {
    await sync();
    await saveProfile(deps(), { name: "Фарзона Раҳимова", phone: "+992900000000" });
    expect(await kept()).toMatchObject({ name: "Фарзона Раҳимова", phone: "+992900000000" });
    await sync();
    expect(await kept()).toMatchObject({ name: "Фарзона Раҳимова", phone: "+992900000000" });
  });

  it("sends the photo to storage and puts it on the profile", async () => {
    await sync();
    const user = await uploadAvatar(deps(), "file:///me.jpg");
    expect(uploads).toEqual(["file:///me.jpg"]);
    expect(discarded).toEqual(["file:///me.jpg"]);
    expect(user.avatar).toMatch(/\/anvil\/avatar\/s1\//);
    expect((await kept()).avatar).toBe(user.avatar);
  });

  it("changes nothing without a connection, and leaves no file behind", async () => {
    await sync();
    online = false;
    await expect(uploadAvatar(deps(), "file:///me.jpg")).rejects.toBeInstanceOf(Offline);
    await expect(saveProfile(deps(), { name: "Other Name" })).rejects.toBeInstanceOf(Offline);
    expect(discarded).toEqual(["file:///me.jpg"]);
    expect(await kept()).toEqual({ id: "s1", name: "s1", email: "s1@x.test" });
  });
});

describe("homework written offline", () => {
  const draft = (over: Partial<Draft> = {}): Draft => ({ assignmentId: "a1", answer: "Done", link: "", photos: [{ local: "file:///one.jpg" }], state: "queued", savedAt: AT, ...over });

  it("waits for the connection, then goes with its photos", async () => {
    await sync();
    await storage.write(keys.draft("s1", "a1"), draft());
    online = false;
    await expect(sync()).rejects.toBeInstanceOf(Offline);
    expect((await readDraft(storage, "s1", "a1"))?.state).toBe("queued");

    online = true;
    await sync();
    expect(uploads).toEqual(["file:///one.jpg"]);
    expect(discarded).toEqual(["file:///one.jpg"]);
    expect(await readDraft(storage, "s1", "a1")).toBeNull();
    const work = (await storage.read<MobileSnapshot>(keys.snapshot("s1")))!.assignments[0]!;
    expect(work).toMatchObject({ status: "submitted", answer: "Done" });
    expect(work.images).toHaveLength(1);
  });

  it("is kept, with the reason, when the server will not take it", async () => {
    await sync();
    await (await getStore()).assignments.update({ id: "a1" }, { $set: { status: "closed" } });
    await storage.write(keys.draft("s1", "a1"), draft({ photos: [] }));
    await sync();
    expect(await readDraft(storage, "s1", "a1")).toMatchObject({ state: "failed", error: "closed", answer: "Done" });
  });

  it("is not sent before the student hands it in", async () => {
    await storage.write(keys.draft("s1", "a1"), draft({ state: "draft" }));
    await sync();
    expect(uploads).toEqual([]);
    expect((await readDraft(storage, "s1", "a1"))?.state).toBe("draft");
  });
});
