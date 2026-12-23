import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hold } from "@/lib/srs/local";
import type { OfflineAnswer, QueueCard } from "@/lib/srs/types";
import { UID_HINT_KEY, readUid, rememberUid } from "./identity";
import { openStore } from "./idb-store";
import { arriveOnDevice, leaveDevice, wipeCards } from "./leave";
import type { LocalMeta } from "./types";

const card = (id: string): QueueCard => ({ cardId: id, deckId: "d1", deckTitle: "Words", mode: "flip", kind: "new", front: `front ${id}`, back: `back ${id}`, dueIn: 0, intervals: [60, 360, 600, 86_400] });
const meta = (uid: string): LocalMeta => ({ uid, skew: 0, lastAt: 0, exhausted: true, answeredToday: 0, nextOrder: 0, loadedAt: 1000 });
const answer = (key: string): OfflineAnswer => ({ key, cardId: "a", rating: 3, durationMs: 4000, at: 1000 });

/** What the browser keeps for the page: the hint of who is signed in. */
function browser() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } });
  return data;
}

/** The device holds cards and one waiting answer for each of these students. */
async function study(...uids: string[]) {
  const store = await openStore();
  for (const uid of uids) {
    await store.replace(uid, hold([card("a"), card("b")], 1000), meta(uid));
    await store.commit(uid, { entry: answer(`k-${uid}`), cardId: "a", back: null, meta: meta(uid) });
  }
  store.close();
}

async function look(uid: string) {
  const store = await openStore();
  const seen = await store.load(uid);
  store.close();
  return { cards: seen.held.length, waiting: seen.pending };
}

/** Every database of the device is deleted, and the deleting is done when this returns. */
async function emptyDevice() {
  for (const { name } of await indexedDB.databases()) {
    if (!name) continue;
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }
}

beforeEach(emptyDevice);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The browser refuses to delete anything from the store (a full disk, a blocked database), until it is restored. */
const refuseDeleting = () =>
  vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(() => {
    throw new Error("the browser says no");
  });

describe("what stays on a device when somebody leaves it", () => {
  it("takes the copy of the cards away and keeps the answers that were not sent yet", async () => {
    browser();
    rememberUid("u1");
    await study("u1");
    expect(await look("u1")).toEqual({ cards: 1, waiting: 1 });

    await leaveDevice();
    expect(readUid()).toBeNull();
    expect(await look("u1")).toEqual({ cards: 0, waiting: 1 });
  });

  it("leaves the cards of anybody else who studied on the device alone", async () => {
    browser();
    rememberUid("u1");
    await study("u1", "u2");
    await leaveDevice();
    expect(await look("u2")).toEqual({ cards: 1, waiting: 1 });
    await wipeCards("u2");
    expect(await look("u2")).toEqual({ cards: 0, waiting: 1 });
  });

  it("does nothing, and makes nothing, when nobody was known on the device", async () => {
    const data = browser();
    await leaveDevice();
    expect(data.has(UID_HINT_KEY)).toBe(false);
    expect(await indexedDB.databases()).toEqual([]);
  });

  it("does not fail when the browser keeps no storage at all", async () => {
    vi.stubGlobal("window", {
      get localStorage(): never {
        throw new Error("blocked");
      },
    });
    await expect(leaveDevice()).resolves.toBeUndefined();
  });
});

describe("a copy that could not be removed", () => {
  it("says so, and a person who leaves stays written down until the copy is gone", async () => {
    browser();
    rememberUid("u1");
    await study("u1");

    const refusing = refuseDeleting();
    expect(await wipeCards("u1")).toBe(false);
    await leaveDevice();
    expect(readUid()).toBe("u1");
    refusing.mockRestore();
    expect(await look("u1")).toEqual({ cards: 1, waiting: 1 });

    await leaveDevice(); // the next page tries again
    expect(readUid()).toBeNull();
    expect(await look("u1")).toEqual({ cards: 0, waiting: 1 });
  });

  it("is no trouble when there is nothing to remove", async () => {
    browser();
    expect(await wipeCards("nobody")).toBe(true);
  });
});

describe("somebody signs in on the device", () => {
  it("is written down when nobody was known before, and the same person coming back keeps their cards", async () => {
    browser();
    await arriveOnDevice("u1");
    expect(readUid()).toBe("u1");
    await study("u1");
    await arriveOnDevice("u1");
    expect(readUid()).toBe("u1");
    expect(await look("u1")).toEqual({ cards: 1, waiting: 1 });
  });

  it("takes the cards of the person who was here before away, and then writes the new one down", async () => {
    browser();
    rememberUid("u1");
    await study("u1", "u2");
    await arriveOnDevice("u2");
    expect(readUid()).toBe("u2");
    expect(await look("u1")).toEqual({ cards: 0, waiting: 1 });
    expect(await look("u2")).toEqual({ cards: 1, waiting: 1 });
  });

  it("keeps the old person written down while their copy is still there, so that the next page tries again", async () => {
    browser();
    rememberUid("u1");
    await study("u1");

    const refusing = refuseDeleting();
    await arriveOnDevice("u2");
    expect(readUid()).toBe("u1");
    refusing.mockRestore();
    expect(await look("u1")).toEqual({ cards: 1, waiting: 1 });

    await arriveOnDevice("u2");
    expect(readUid()).toBe("u2");
    expect(await look("u1")).toEqual({ cards: 0, waiting: 1 });
  });
});

