import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfflineAnswer } from "@/lib/srs/types";
import { lockName } from "./background";
import { DB_NAME, openStore } from "./idb-store";
import type { LocalMeta, LocalStore } from "./types";

/**
 * `public/cards-sync.js` is plain JavaScript that the service worker loads to send the answers a student gave without a
 * connection. It is run here exactly as it is shipped, in a bare context that only has what a worker would give it, against
 * the database the page's own store writes: that is what keeps the two sides of the contract in step.
 */
const source = readFileSync(new URL("../../../../public/cards-sync.js", import.meta.url), "utf8");

interface Fake {
  indexedDB: IDBFactory;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  navigator?: { locks?: { request: (name: string, options: { ifAvailable: boolean }, run: (lock: object | null) => unknown) => Promise<unknown> } };
  clients?: { matchAll: (options: object) => Promise<Array<{ postMessage: (message: unknown) => void }>> };
  flushCardsOutbox?: () => Promise<number>;
}

function worker(parts: Omit<Fake, "flushCardsOutbox">): Required<Pick<Fake, "flushCardsOutbox">> {
  const scope: Record<string, unknown> = { ...parts };
  scope.self = scope;
  vm.runInNewContext(source, scope);
  return scope as Required<Pick<Fake, "flushCardsOutbox">>;
}

const meta = (uid: string): LocalMeta => ({ uid, skew: 0, lastAt: 0, exhausted: true, answeredToday: 0, nextOrder: 0, loadedAt: 1 });
const answer = (key: string, over: Partial<OfflineAnswer> = {}): OfflineAnswer => ({ key, cardId: `card-${key}`, rating: 3, durationMs: 4000, at: 1000, ...over });

async function keep(store: LocalStore, uid: string, answers: OfflineAnswer[]) {
  for (const entry of answers) await store.commit(uid, { entry, cardId: entry.cardId, back: null, meta: meta(uid) });
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const accepted = (answers: Array<{ key: string }>) => json({ serverNow: 5000, results: answers.map((a) => ({ key: a.key, status: "applied" })) });
const bodyOf = (init: RequestInit) => JSON.parse(String(init.body)) as { op: string; uid: string; answers: Array<Record<string, unknown>> };

describe("sending the outbox from the service worker", () => {
  let factory: IDBFactory;
  let store: LocalStore;
  let seen: Array<{ url: string; init: RequestInit }>;
  let respond: (init: RequestInit) => Promise<Response> | Response;
  let told: unknown[];

  const run = (extra: Partial<Fake> = {}) => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return respond(init);
    });
    return worker({ indexedDB: factory, fetch, clients: { matchAll: async () => [{ postMessage: (m: unknown) => told.push(m) }] }, ...extra });
  };

  beforeEach(async () => {
    factory = new IDBFactory();
    store = await openStore(factory);
    seen = [];
    told = [];
    respond = (init) => accepted(bodyOf(init).answers as Array<{ key: string }>);
  });

  it("does not create the database on a device where nobody has studied", async () => {
    const empty = new IDBFactory();
    const scope = worker({ indexedDB: empty, fetch: async () => json({}) });
    await expect(scope.flushCardsOutbox()).resolves.toBe(0);
    expect((await empty.databases()).map((d) => d.name)).not.toContain(DB_NAME);
  });

  it("has nothing to do, and says nothing, when the outbox is empty", async () => {
    await expect(run().flushCardsOutbox()).resolves.toBe(0);
    expect(seen).toEqual([]);
    expect(told).toEqual([]);
  });

  it("sends each student's answers in the order they were given, as the server expects them, and empties the outbox", async () => {
    await keep(store, "u1", [answer("a1", { at: 1000 }), answer("a2", { at: 2000, last: true })]);
    await keep(store, "u2", [answer("b1", { rating: 1, durationMs: 900 })]);

    await expect(run().flushCardsOutbox()).resolves.toBe(3);

    expect(seen.map((s) => s.url)).toEqual(["/api/cards", "/api/cards"]);
    expect(seen[0]!.init).toMatchObject({ method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" } });
    // No row number and no owner inside an answer; `last` only where it is true.
    expect(bodyOf(seen[0]!.init)).toEqual({
      op: "sync",
      uid: "u1",
      answers: [
        { key: "a1", cardId: "card-a1", rating: 3, durationMs: 4000, at: 1000 },
        { key: "a2", cardId: "card-a2", rating: 3, durationMs: 4000, at: 2000, last: true },
      ],
    });
    expect(bodyOf(seen[1]!.init)).toEqual({ op: "sync", uid: "u2", answers: [{ key: "b1", cardId: "card-b1", rating: 1, durationMs: 900, at: 1000 }] });
    expect(await store.countPending("u1")).toBe(0);
    expect(await store.countPending("u2")).toBe(0);
    expect(await store.owners()).toEqual([]);
    // Whoever has the study page open is told, so its numbers follow.
    expect(told).toEqual([{ type: "cards-synced" }]);
  });

  it("sends a long outbox in parts of 50, oldest first", async () => {
    await keep(store, "u1", Array.from({ length: 120 }, (_, i) => answer(`k${String(i).padStart(3, "0")}`, { at: 1000 + i })));
    await expect(run().flushCardsOutbox()).resolves.toBe(120);
    expect(seen.map((s) => bodyOf(s.init).answers.length)).toEqual([50, 50, 20]);
    const keys = seen.flatMap((s) => bodyOf(s.init).answers.map((a) => a.key));
    expect(keys).toEqual(Array.from({ length: 120 }, (_, i) => `k${String(i).padStart(3, "0")}`));
  });

  it.each([401, 403, 409])("leaves the answers where they are when the server answers %i, and goes on with the next student", async (status) => {
    await keep(store, "u1", [answer("a1"), answer("a2")]);
    await keep(store, "u2", [answer("b1")]);
    respond = (init) => (bodyOf(init).uid === "u1" ? json({ error: "no" }, status) : accepted(bodyOf(init).answers as Array<{ key: string }>));

    await expect(run().flushCardsOutbox()).resolves.toBe(1);
    expect(await store.countPending("u1")).toBe(2);
    expect(await store.countPending("u2")).toBe(0);
  });

  it("fails, so the browser tries again later, when there is no connection, and loses nothing", async () => {
    await keep(store, "u1", [answer("a1")]);
    respond = () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(run().flushCardsOutbox()).rejects.toThrow();
    expect(await store.countPending("u1")).toBe(1);
    expect(told).toEqual([]);
  });

  it.each([
    ["a server error", () => json({ error: "boom" }, 500)],
    ["a page from a captive portal", () => new Response("<html>log in to the wifi</html>", { status: 200 })],
    ["a reply about other answers than were sent", () => json({ serverNow: 1, results: [{ key: "someone-else", status: "applied" }] })],
    ["a reply that is too short", () => json({ serverNow: 1, results: [] })],
  ])("keeps the answers when it gets %s", async (_name, reply) => {
    await keep(store, "u1", [answer("a1")]);
    respond = reply;
    await expect(run().flushCardsOutbox()).rejects.toThrow();
    expect(await store.countPending("u1")).toBe(1);
  });

  it("keeps what the server confirmed confirmed when a later part fails", async () => {
    await keep(store, "u1", Array.from({ length: 60 }, (_, i) => answer(`k${String(i).padStart(2, "0")}`, { at: 1000 + i })));
    let calls = 0;
    respond = (init) => {
      if (++calls === 2) throw new TypeError("Failed to fetch");
      return accepted(bodyOf(init).answers as Array<{ key: string }>);
    };
    await expect(run().flushCardsOutbox()).rejects.toThrow();
    expect(await store.countPending("u1")).toBe(10);
    expect((await store.pending("u1", 100))[0]!.key).toBe("k50");
  });

  it("lets go of an answer the server will never take, and sends the rest", async () => {
    await keep(store, "u1", [answer("a"), answer("bad"), answer("c")]);
    respond = (init) => {
      const { answers } = bodyOf(init);
      return answers.some((a) => a.key === "bad") ? json({ error: "invalid" }, 400) : accepted(answers as Array<{ key: string }>);
    };
    await expect(run().flushCardsOutbox()).resolves.toBe(2);
    expect(await store.countPending("u1")).toBe(0);
    expect(seen.map((s) => bodyOf(s.init).answers.map((a) => a.key))).toEqual([["a", "bad", "c"], ["a"], ["bad"], ["c"]]);
  });

  it("works one student at a time, under the same lock the page takes", async () => {
    await keep(store, "u1", [answer("a1")]);
    await keep(store, "u2", [answer("b1")]);
    const taken: Array<{ name: string; options: unknown }> = [];
    const locks = {
      request: async (name: string, options: { ifAvailable: boolean }, work: (lock: object | null) => unknown) => {
        taken.push({ name, options });
        // The page is sending u1's answers at this moment; u2 is free.
        return work(name === lockName("u1") ? null : { name });
      },
    };
    await expect(run({ navigator: { locks } }).flushCardsOutbox()).resolves.toBe(1);
    expect(taken).toEqual([
      { name: lockName("u1"), options: { ifAvailable: true } },
      { name: lockName("u2"), options: { ifAvailable: true } },
    ]);
    // What somebody else is already sending is left to them.
    expect(await store.countPending("u1")).toBe(1);
    expect(await store.countPending("u2")).toBe(0);
  });

  it("goes on without Web Locks", async () => {
    await keep(store, "u1", [answer("a1")]);
    await expect(run({ navigator: {} }).flushCardsOutbox()).resolves.toBe(1);
  });

  it("is not stopped by a worker that cannot reach the pages", async () => {
    await keep(store, "u1", [answer("a1")]);
    const fetch = async (_url: string, init: RequestInit) => accepted(bodyOf(init).answers as Array<{ key: string }>);
    await expect(worker({ indexedDB: factory, fetch }).flushCardsOutbox()).resolves.toBe(1);
  });
});
