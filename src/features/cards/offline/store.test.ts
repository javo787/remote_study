import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { hold, type Held } from "@/lib/srs/local";
import type { OfflineAnswer, QueueCard } from "@/lib/srs/types";
import { IdbStore, openStore } from "./idb-store";
import { MemoryStore } from "./memory-store";
import type { LocalMeta, LocalStore } from "./types";

const card = (id: string, kind: QueueCard["kind"] = "new"): QueueCard => ({
  cardId: id,
  deckId: "d1",
  deckTitle: "Words",
  mode: "flip",
  kind,
  front: `front ${id}`,
  back: `back ${id}`,
  dueIn: 0,
  intervals: [60, 360, 600, 86_400],
});
const meta = (uid: string, over: Partial<LocalMeta> = {}): LocalMeta => ({ uid, skew: 0, lastAt: 0, exhausted: true, answeredToday: 0, nextOrder: 0, loadedAt: 1000, ...over });
const answer = (key: string, over: Partial<OfflineAnswer> = {}): OfflineAnswer => ({ key, cardId: "a", rating: 3, durationMs: 4000, at: 1000, ...over });

const makers: Array<[string, () => Promise<LocalStore>]> = [
  ["memory", async () => new MemoryStore()],
  ["IndexedDB", async () => openStore(new IDBFactory())],
];

describe.each(makers)("the device's store (%s)", (name, make) => {
  let store: LocalStore;
  beforeEach(async () => {
    store = await make();
  });

  it("starts empty", async () => {
    expect(await store.load("u1")).toEqual({ held: [], meta: null, pending: 0 });
    expect(await store.owners()).toEqual([]);
  });

  it("is persistent exactly when it is IndexedDB", () => {
    expect(store.persistent).toBe(name === "IndexedDB");
  });

  it("keeps a queue in the order the server sent it, and replaces it with the next one", async () => {
    const first = hold([card("a"), card("b"), card("c", "learning")], 1000);
    await store.replace("u1", first, meta("u1", { nextOrder: 3 }));
    const loaded = await store.load("u1");
    expect(loaded.held.map((h) => h.card.cardId)).toEqual(["a", "b", "c"]);
    expect(loaded.meta).toMatchObject({ uid: "u1", nextOrder: 3, exhausted: true });

    await store.replace("u1", hold([card("x")], 2000), meta("u1", { loadedAt: 2000 }));
    expect((await store.load("u1")).held.map((h) => h.card.cardId)).toEqual(["x"]);
  });

  it("adds more cards after the ones it holds", async () => {
    await store.replace("u1", hold([card("a"), card("b")], 1000), meta("u1"));
    await store.append("u1", hold([card("c"), card("d")], 1000, 2), meta("u1", { nextOrder: 4 }));
    const loaded = await store.load("u1");
    expect(loaded.held.map((h) => h.card.cardId)).toEqual(["a", "b", "c", "d"]);
    expect(loaded.meta!.nextOrder).toBe(4);
  });

  it("keeps each student's work apart", async () => {
    await store.replace("u1", hold([card("a")], 1000), meta("u1"));
    await store.replace("u2", hold([card("b"), card("c")], 1000), meta("u2"));
    await store.commit("u2", { entry: answer("k1", { cardId: "b" }), cardId: "b", back: null, meta: meta("u2") });
    expect((await store.load("u1")).held.map((h) => h.card.cardId)).toEqual(["a"]);
    expect(await store.load("u1")).toMatchObject({ pending: 0 });
    expect(await store.load("u2")).toMatchObject({ pending: 1 });
    expect(await store.owners()).toEqual(["u2"]);
  });

  it("settles an answer in one step: the answer, what became of the card, and the numbers", async () => {
    await store.replace("u1", hold([card("a"), card("b")], 1000), meta("u1"));
    const back: Held = { card: { ...card("a", "learning"), dueIn: 600 }, order: 0, availableAt: 601_000 };
    await store.commit("u1", { entry: answer("k1", { cardId: "a" }), cardId: "a", back, meta: meta("u1", { lastAt: 1000, answeredToday: 1 }) });
    await store.commit("u1", { entry: answer("k2", { cardId: "b", at: 2000, last: true }), cardId: "b", back: null, meta: meta("u1", { lastAt: 2000, answeredToday: 2 }) });

    const loaded = await store.load("u1");
    expect(loaded.held).toEqual([back]);
    expect(loaded.meta).toMatchObject({ lastAt: 2000, answeredToday: 2 });
    expect(loaded.pending).toBe(2);
  });

  it("hands out waiting answers oldest first, as they were given, and forgets them once the server has them", async () => {
    await store.replace("u1", hold([card("a"), card("b"), card("c")], 1000), meta("u1"));
    for (const [i, id] of ["a", "b", "c"].entries()) await store.commit("u1", { entry: answer(`k${i}`, { cardId: id, at: 1000 + i }), cardId: id, back: null, meta: meta("u1") });

    expect((await store.pending("u1", 2)).map((a) => a.key)).toEqual(["k0", "k1"]);
    const all = await store.pending("u1", 50);
    expect(all.map((a) => a.key)).toEqual(["k0", "k1", "k2"]);
    expect(all[2]).toEqual({ key: "k2", cardId: "c", rating: 3, durationMs: 4000, at: 1002 }); // nothing but the answer

    await store.ack("u1", ["k0", "k2", "never-sent"]);
    expect((await store.pending("u1", 50)).map((a) => a.key)).toEqual(["k1"]);
    expect(await store.countPending("u1")).toBe(1);
    await store.ack("u1", []);
    await store.ack("u1", ["k1"]);
    expect(await store.owners()).toEqual([]);
  });

  it("settles a card without an answer when the server judged it, and drops a card that is skipped", async () => {
    await store.replace("u1", hold([card("a"), card("b")], 1000), meta("u1"));
    await store.commit("u1", { cardId: "a", back: null, meta: meta("u1", { answeredToday: 1 }) });
    await store.drop("u1", "b", meta("u1", { answeredToday: 1 }));
    const loaded = await store.load("u1");
    expect(loaded.held).toEqual([]);
    expect(loaded.pending).toBe(0);
  });

  it("clears one student's queue, and their answers only when told to", async () => {
    await store.replace("u1", hold([card("a")], 1000), meta("u1"));
    await store.replace("u2", hold([card("b")], 1000), meta("u2"));
    await store.commit("u1", { entry: answer("k1"), cardId: "a", back: null, meta: meta("u1") });

    await store.clear("u1", false);
    expect(await store.load("u1")).toEqual({ held: [], meta: null, pending: 1 });
    expect((await store.load("u2")).held).toHaveLength(1);
    await store.clear("u1", true);
    expect((await store.load("u1")).pending).toBe(0);
  });

  it("refuses the same answer twice", async () => {
    await store.replace("u1", hold([card("a")], 1000), meta("u1"));
    await store.commit("u1", { entry: answer("k1"), cardId: "a", back: null, meta: meta("u1") });
    if (name === "IndexedDB") {
      await expect(store.commit("u1", { entry: answer("k1"), cardId: "a", back: null, meta: meta("u1") })).rejects.toBeTruthy();
      expect(await store.countPending("u1")).toBe(1);
    }
  });
});

describe("opening the store", () => {
  it("falls back to memory when there is no IndexedDB", async () => {
    expect(await openStore(null)).toBeInstanceOf(MemoryStore);
  });

  it("falls back to memory when the database cannot be opened", async () => {
    const broken = { open: () => { throw new Error("denied"); } } as unknown as IDBFactory;
    expect(await openStore(broken)).toBeInstanceOf(MemoryStore);
  });

  it("keeps what was written when the page is opened again", async () => {
    const factory = new IDBFactory();
    const first = await openStore(factory);
    expect(first).toBeInstanceOf(IdbStore);
    await first.replace("u1", hold([card("a")], 1000), meta("u1"));
    await first.commit("u1", { entry: answer("k1"), cardId: "a", back: null, meta: meta("u1") });
    first.close();

    const second = await openStore(factory);
    expect(await second.load("u1")).toMatchObject({ held: [], pending: 1 });
    expect((await second.pending("u1", 10)).map((a) => a.key)).toEqual(["k1"]);
  });
});
