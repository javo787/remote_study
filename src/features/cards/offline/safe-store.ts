import type { Held } from "@/lib/srs/local";
import { MemoryStore } from "./memory-store";
import type { LocalMeta, LocalStore, Restored, Step, Waiting } from "./types";

/**
 * Keeps the study screen going when the browser's storage lets it down (the disk is full, the database was closed
 * under the page, a private window changed its mind). The call that failed is made again on a copy in memory, and every
 * later call goes there: answers are still kept and sent for as long as the page lives, which is better than losing them.
 * What was only in the old storage stays there for the next time the page is opened.
 */
export class SafeStore implements LocalStore {
  private inner: LocalStore;
  /** The error that made it give up on the real storage, if it did. */
  failure: unknown = null;

  constructor(inner: LocalStore, private readonly onFailure?: (error: unknown) => void) {
    this.inner = inner;
  }

  get persistent(): boolean {
    return this.inner.persistent;
  }

  private async guard<T>(call: (store: LocalStore) => Promise<T>): Promise<T> {
    try {
      return await call(this.inner);
    } catch (error) {
      if (this.inner instanceof MemoryStore) throw error;
      this.failure = error;
      this.inner = new MemoryStore();
      this.onFailure?.(error);
      return call(this.inner);
    }
  }

  load = (uid: string): Promise<Restored> => this.guard((s) => s.load(uid));
  replace = (uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> => this.guard((s) => s.replace(uid, held, meta));
  append = (uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> => this.guard((s) => s.append(uid, held, meta));
  commit = (uid: string, step: Step): Promise<void> => this.guard((s) => s.commit(uid, step));
  drop = (uid: string, cardId: string, meta: LocalMeta): Promise<void> => this.guard((s) => s.drop(uid, cardId, meta));
  pending = (uid: string, limit: number): Promise<Waiting[]> => this.guard((s) => s.pending(uid, limit));
  countPending = (uid: string): Promise<number> => this.guard((s) => s.countPending(uid));
  ack = (uid: string, keys: readonly string[]): Promise<void> => this.guard((s) => s.ack(uid, keys));
  owners = (): Promise<string[]> => this.guard((s) => s.owners());
  clear = (uid: string, answers: boolean): Promise<void> => this.guard((s) => s.clear(uid, answers));

  close(): void {
    this.inner.close();
  }
}
