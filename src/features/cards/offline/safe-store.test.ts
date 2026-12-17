import { describe, expect, it, vi } from "vitest";
import { hold } from "@/lib/srs/local";
import type { QueueCard } from "@/lib/srs/types";
import { MemoryStore } from "./memory-store";
import { SafeStore } from "./safe-store";
import type { LocalMeta, LocalStore } from "./types";

const card: QueueCard = { cardId: "a", deckId: "d", deckTitle: "D", mode: "flip", kind: "new", front: "f", back: "b", dueIn: 0, intervals: [60, 360, 600, 86_400] };
const meta: LocalMeta = { uid: "u1", skew: 0, lastAt: 0, exhausted: true, answeredToday: 0, nextOrder: 1, loadedAt: 1 };
const answer = { key: "k1", cardId: "a", rating: 3 as const, durationMs: 4000, at: 1 };

/** A store whose disk has just filled up. */
function failing(): LocalStore {
  const fail = () => Promise.reject(new DOMException("full", "QuotaExceededError"));
  return { persistent: true, load: fail, replace: fail, append: fail, commit: fail, drop: fail, pending: fail, countPending: fail, ack: fail, owners: fail, clear: fail, close: () => {} };
}

describe("SafeStore", () => {
  it("passes everything through while the storage works", async () => {
    const inner = new MemoryStore();
    const store = new SafeStore(inner);
    await store.replace("u1", hold([card], 1), meta);
    expect((await inner.load("u1")).held).toHaveLength(1);
    expect(store.failure).toBeNull();
  });

  it("keeps the answer the storage refused, and everything after it, in memory", async () => {
    const onFailure = vi.fn();
    const store = new SafeStore(failing(), onFailure);
    expect(store.persistent).toBe(true);

    await store.commit("u1", { entry: answer, cardId: "a", back: null, meta });
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(store.persistent).toBe(false);
    expect(store.failure).toBeInstanceOf(DOMException);
    expect(await store.pending("u1", 10)).toEqual([answer]);

    await store.ack("u1", ["k1"]);
    expect(await store.countPending("u1")).toBe(0);
    expect(onFailure).toHaveBeenCalledTimes(1); // gave up once, not on every call
  });

  it("lets an error from the memory copy through", async () => {
    const store = new SafeStore(new MemoryStore());
    const broken = Object.assign(store, { commit: () => Promise.reject(new Error("no")) });
    await expect(broken.commit("u1", { cardId: "a", back: null, meta })).rejects.toThrow("no");
  });
});
