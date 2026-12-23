import type { Held } from "@/lib/srs/local";
import type { OfflineAnswer } from "@/lib/srs/types";
import type { LocalMeta, LocalStore, Restored, Step, Waiting } from "./types";

interface Box {
  held: Map<string, Held>;
  meta: LocalMeta | null;
  outbox: OfflineAnswer[];
}

const copy = <T>(value: T): T => structuredClone(value);

/** The same promises as the IndexedDB store, kept in memory: for browsers without a usable IndexedDB, and for tests. */
export class MemoryStore implements LocalStore {
  readonly persistent = false;
  private readonly boxes = new Map<string, Box>();

  private box(uid: string): Box {
    let box = this.boxes.get(uid);
    if (!box) this.boxes.set(uid, (box = { held: new Map(), meta: null, outbox: [] }));
    return box;
  }

  async load(uid: string): Promise<Restored> {
    const box = this.box(uid);
    return { held: copy([...box.held.values()]).sort((a, b) => a.order - b.order), meta: copy(box.meta), pending: box.outbox.length };
  }

  async replace(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> {
    const box = this.box(uid);
    box.held = new Map(copy(held).map((h) => [h.card.cardId, h]));
    box.meta = copy(meta);
  }

  async append(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void> {
    const box = this.box(uid);
    for (const h of copy(held)) box.held.set(h.card.cardId, h);
    box.meta = copy(meta);
  }

  async commit(uid: string, step: Step): Promise<void> {
    const box = this.box(uid);
    if (step.entry) box.outbox.push(copy(step.entry));
    if (step.back) box.held.set(step.cardId, copy(step.back));
    else box.held.delete(step.cardId);
    box.meta = copy(step.meta);
  }

  async drop(uid: string, cardId: string, meta: LocalMeta): Promise<void> {
    const box = this.box(uid);
    box.held.delete(cardId);
    box.meta = copy(meta);
  }

  async pending(uid: string, limit: number): Promise<Waiting[]> {
    return copy(this.box(uid).outbox.slice(0, limit));
  }

  async countPending(uid: string): Promise<number> {
    return this.box(uid).outbox.length;
  }

  async ack(uid: string, keys: readonly string[]): Promise<void> {
    const gone = new Set(keys);
    const box = this.box(uid);
    box.outbox = box.outbox.filter((a) => !gone.has(a.key));
  }

  async owners(): Promise<string[]> {
    return [...this.boxes].filter(([, box]) => box.outbox.length > 0).map(([uid]) => uid);
  }

  async clear(uid: string, answers: boolean): Promise<void> {
    const box = this.box(uid);
    box.held.clear();
    box.meta = null;
    if (answers) box.outbox = [];
  }

  close(): void {}
}
