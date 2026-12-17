import type { Held } from "@/lib/srs/local";
import { MemoryStore } from "./memory-store";
import type { LocalMeta, LocalStore, Restored, Step, Waiting } from "./types";

/**
 * The device's own copy of a student's work, in IndexedDB.
 *
 *  - `slots`  the cards still to show, one row per card: `${uid}:${cardId}`
 *  - `outbox` the answers the server has not confirmed, in the order they were given (`seq`)
 *  - `meta`   one row per student
 *
 * `public/cards-sync.js` reads and empties the outbox from the service worker (Background Sync), so the names and the
 * shape of an outbox row are a contract with that file: keep them in step (there is a test that does).
 */
export const DB_NAME = "anvil-cards";
const DB_VERSION = 1;

interface SlotRow {
  id: string;
  uid: string;
  cardId: string;
  order: number;
  availableAt: number;
  card: Held["card"];
}

type OutboxRow = Waiting & { seq?: number; uid: string };

const slotId = (uid: string, cardId: string) => `${uid}:${cardId}`;
const toRow = (uid: string, held: Held): SlotRow => ({ id: slotId(uid, held.card.cardId), uid, cardId: held.card.cardId, order: held.order, availableAt: held.availableAt, card: held.card });
const toHeld = (row: SlotRow): Held => ({ card: row.card, order: row.order, availableAt: row.availableAt });
const toWaiting = ({ seq: _seq, uid: _uid, ...entry }: OutboxRow): Waiting => entry;

const wrap = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("slots", { keyPath: "id" }).createIndex("uid", "uid");
      const outbox = db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
      outbox.createIndex("uid", "uid");
      outbox.createIndex("key", "key", { unique: true });
      db.createObjectStore("meta", { keyPath: "uid" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The database is blocked by another tab."));
  });
}

export class IdbStore implements LocalStore {
  readonly persistent = true;

  constructor(private readonly db: IDBDatabase) {
    // A newer version of the app in another tab wants to upgrade the database: step aside.
    db.onversionchange = () => db.close();
  }

  /** Runs `work` inside one transaction and resolves with its result once the transaction has been committed. */
  private run<T>(names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = this.db.transaction(names, mode);
      } catch (error) {
        reject(error);
        return;
      }
      let result: T;
      tx.oncomplete = () => resolve(result);
      // A failed request aborts the transaction (unless handled), and the reason is only known once it has.
      tx.onabort = () => reject(tx.error ?? new Error("The transaction was aborted."));
      try {
        Promise.resolve(work(tx)).then(
          (value) => void (result = value),
          (error) => {
            try {
              tx.abort();
            } catch {
              /* already finished */
            }
            reject(error);
          },
        );
      } catch (error) {
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
        reject(error);
      }
    });
  }

  load(uid: string): Promise<Restored> {
    return this.run(["slots", "outbox", "meta"], "readonly", async (tx) => {
      const rows = (await wrap(tx.objectStore("slots").index("uid").getAll(uid))) as SlotRow[];
      const meta = (await wrap(tx.objectStore("meta").get(uid))) as LocalMeta | undefined;
      const pending = await wrap(tx.objectStore("outbox").index("uid").count(uid));
      return { held: rows.map(toHeld).sort((a, b) => a.order - b.order), meta: meta ?? null, pending };
    });
  }

  replace(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> {
    return this.run(["slots", "meta"], "readwrite", async (tx) => {
      const slots = tx.objectStore("slots");
      for (const key of await wrap(slots.index("uid").getAllKeys(uid))) slots.delete(key);
      for (const h of held) slots.put(toRow(uid, h));
      tx.objectStore("meta").put(meta);
    });
  }

  append(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> {
    return this.run(["slots", "meta"], "readwrite", (tx) => {
      const slots = tx.objectStore("slots");
      for (const h of held) slots.put(toRow(uid, h));
      tx.objectStore("meta").put(meta);
    });
  }

  commit(uid: string, step: Step): Promise<void> {
    return this.run(["slots", "outbox", "meta"], "readwrite", (tx) => {
      if (step.entry) tx.objectStore("outbox").add({ ...step.entry, uid });
      const slots = tx.objectStore("slots");
      if (step.back) slots.put(toRow(uid, step.back));
      else slots.delete(slotId(uid, step.cardId));
      tx.objectStore("meta").put(step.meta);
    });
  }

  drop(uid: string, cardId: string, meta: LocalMeta): Promise<void> {
    return this.run(["slots", "meta"], "readwrite", (tx) => {
      tx.objectStore("slots").delete(slotId(uid, cardId));
      tx.objectStore("meta").put(meta);
    });
  }

  pending(uid: string, limit: number): Promise<Waiting[]> {
    return this.run(["outbox"], "readonly", async (tx) => {
      // Rows with the same `uid` come back in the order of their `seq`: the order the answers were given in.
      const rows = (await wrap(tx.objectStore("outbox").index("uid").getAll(uid, limit))) as OutboxRow[];
      return rows.map(toWaiting);
    });
  }

  countPending(uid: string): Promise<number> {
    return this.run(["outbox"], "readonly", (tx) => wrap(tx.objectStore("outbox").index("uid").count(uid)));
  }

  ack(_uid: string, keys: readonly string[]): Promise<void> {
    if (!keys.length) return Promise.resolve();
    return this.run(["outbox"], "readwrite", (tx) => {
      const outbox = tx.objectStore("outbox");
      const byKey = outbox.index("key");
      for (const key of keys) {
        const found = byKey.getKey(key);
        found.onsuccess = () => {
          if (found.result !== undefined) outbox.delete(found.result);
        };
      }
    });
  }

  owners(): Promise<string[]> {
    return this.run(["outbox"], "readonly", (tx) => {
      const uids: string[] = [];
      return new Promise<string[]>((resolve, reject) => {
        const cursor = tx.objectStore("outbox").index("uid").openKeyCursor(null, "nextunique");
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at) return resolve(uids);
          uids.push(String(at.key));
          at.continue();
        };
        cursor.onerror = () => reject(cursor.error);
      });
    });
  }

  clear(uid: string, answers: boolean): Promise<void> {
    return this.run(["slots", "outbox", "meta"], "readwrite", async (tx) => {
      const slots = tx.objectStore("slots");
      for (const key of await wrap(slots.index("uid").getAllKeys(uid))) slots.delete(key);
      tx.objectStore("meta").delete(uid);
      if (answers) {
        const outbox = tx.objectStore("outbox");
        for (const key of await wrap(outbox.index("uid").getAllKeys(uid))) outbox.delete(key);
      }
    });
  }

  close(): void {
    this.db.close();
  }
}

/** The device's IndexedDB if it works, otherwise a copy in memory that lasts as long as the page. */
export async function openStore(factory: IDBFactory | null = typeof indexedDB === "undefined" ? null : indexedDB): Promise<LocalStore> {
  if (!factory) return new MemoryStore();
  try {
    return new IdbStore(await openDatabase(factory));
  } catch {
    return new MemoryStore();
  }
}
