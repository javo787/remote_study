import type { Held } from "@/lib/srs/local";
import type { OfflineAnswer } from "@/lib/srs/types";

/**
 * What the device keeps for each student who studies on it: the cards it still has to show, the answers the server
 * has not confirmed yet, and a few numbers about the queue. Nothing is shared between students.
 */

export interface LocalMeta {
  uid: string;
  /** Server clock minus device clock, in ms, as of the last answer from the server. */
  skew: number;
  /** The time on the last answer given: the next one is stamped after it, whatever the device clock does. */
  lastAt: number;
  /** The server had nothing more to send when the queue was last loaded. */
  exhausted: boolean;
  /** Careful answers counted today: the server's number when the queue was loaded, plus the ones given since. */
  answeredToday: number;
  /** The order number the next card loaded will get, so a queue loaded later goes after the one held now. */
  nextOrder: number;
  /** When the queue was loaded, on the server's clock. */
  loadedAt: number;
}

export interface Restored {
  held: Held[];
  meta: LocalMeta | null;
  /** Answers waiting to be sent. */
  pending: number;
}

/** One answer waiting to be sent, as it sits in the outbox. */
export type Waiting = OfflineAnswer;

export interface Step {
  /** The answer to keep until the server has it; absent when a card only leaves or returns to the queue (a typed answer was judged by the server). */
  entry?: OfflineAnswer;
  cardId: string;
  /** The card as it goes back into the queue, or `null` when it is done for today. */
  back: Held | null;
  meta: LocalMeta;
}

/**
 * Where the device keeps its work. The browser's IndexedDB in practice; a plain in-memory copy when that is not
 * available (some private windows) and in tests. Each method is atomic: a closed tab never leaves half an answer.
 */
export interface LocalStore {
  /** `false` when what is kept here is lost with the page. */
  readonly persistent: boolean;
  load(uid: string): Promise<Restored>;
  /** Replaces the queue with a fresh one from the server. The answers waiting to be sent stay where they are. */
  replace(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void>;
  /** Adds cards to the queue. */
  append(uid: string, held: readonly Held[], meta: LocalMeta): Promise<void>;
  /** One answer or one card settled, together with the numbers that go with it. */
  commit(uid: string, step: Step): Promise<void>;
  /** Takes a card out of the queue without an answer (a typed card with no connection). */
  drop(uid: string, cardId: string, meta: LocalMeta): Promise<void>;
  /** The oldest answers waiting, in the order they were given. */
  pending(uid: string, limit: number): Promise<Waiting[]>;
  countPending(uid: string): Promise<number>;
  /** The server has these: they leave the outbox. */
  ack(uid: string, keys: readonly string[]): Promise<void>;
  /** Everyone who has answers waiting on this device. */
  owners(): Promise<string[]>;
  /** Forgets one student's queue, numbers and (when `answers`) waiting answers. */
  clear(uid: string, answers: boolean): Promise<void>;
  close(): void;
}
