import { afterTyped, countsOf, hold, isAttentive, isLast, measureSkew, rate, stamp, type Held } from "@/lib/srs/local";
import { nextSlot } from "@/lib/srs/session";
import { SRS, type Counts, type OfflineAnswer, type QueueCard, type Rating, type SyncResponse } from "@/lib/srs/types";
import { isQueueResponse, isSyncResponse, isTypedResponse, Offline, type Post, type Reply } from "./api";
import { lockName } from "./background";
import type { LocalMeta, LocalStore, Restored } from "./types";

/**
 * Everything the study screen does, without the screen. The student works on the cards the device holds, scheduled by
 * the same FSRS as on the server, and every answer is kept in the device's outbox until the server confirms it. So the
 * screen never waits for the network, and a lost connection costs nothing: the outbox is sent when there is one again.
 *
 *   boot      send what the device kept, then ask the server for today's cards (or fall back to the device's copy)
 *   rate      schedule the card here, keep the answer, move on; sending happens in the background
 *   typed     typed decks are judged by the server (the answer never leaves it before the student has tried), so they
 *             need the connection; offline, such a card can be skipped and stays due
 *   top up    when the held queue runs low and the server has more, fetch the next part
 *
 * React reads it through `subscribe` / `getSnapshot` (see useStudy.ts).
 */

export type Phase = "boot" | "ready" | "done" | "needsInternet" | "signedOut" | "forbidden";

export interface Snapshot {
  phase: Phase;
  uid: string | null;
  /** The card to show now. `null` when there is none (yet): see `phase` and `waitingUntil`. */
  card: QueueCard | null;
  /** Server clock time of the next learning step when the only cards left are not due yet. */
  waitingUntil: number | null;
  /** What is left to do, by kind (only the deck being studied, if one was chosen). */
  counts: Counts;
  /** Careful answers today, the goal for the day's streak, and how many cards of other decks are left. */
  answered: number;
  goal: number;
  elsewhere: number;
  /** Answers the server has not confirmed yet. */
  pending: number;
  syncing: boolean;
  /** `false` after a request found no connection. */
  online: boolean;
  /** The session has ended: the answers wait on this device until the student signs in again. */
  signedOut: boolean;
  /** The answers waiting on this device belong to another account. */
  otherAccount: boolean;
  /** The cards came from the device's own copy, not from the server a moment ago. */
  fromDevice: boolean;
  /** Everything is kept on the device and survives a closed tab. */
  persistent: boolean;
  /** The server has more cards than the device holds. */
  more: boolean;
  loadingMore: boolean;
  /** Cards put aside in this session because they need the connection. */
  skipped: number;
  /** The server's clock as the device estimates it at the time of the snapshot. */
  now: number;
}

export type TypedResult =
  | { ok: true; correct: boolean; expected: string; extra?: string }
  | { ok: false; reason: "offline" | "signedOut" | "failed" };

export interface Timer {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface Deps {
  store: LocalStore;
  post: Post;
  /** The device's clock, ms. */
  now?: () => number;
  /** Who the device remembers as signed in, to find their cards when there is no connection to ask. */
  uidHint?: () => string | null;
  /** Called when the server has said whose cards these are. */
  remember?: (uid: string) => void;
  key?: () => string;
  /** Asks the service worker to send the outbox when the connection comes back. */
  registerSync?: () => void;
  /** Keeps the page and the service worker from sending the same answers at once. */
  lock?: <T>(name: string, work: () => Promise<T>) => Promise<T | "busy">;
  timer?: Timer;
  /** Study only this deck. */
  deckId?: string;
}

/** Why sending did not (completely) work. */
type Failure = "offline" | "signedOut" | "otherUser" | "server" | "busy";
export type Outcome = { ok: true } | { ok: false; reason: Failure };

interface Inner {
  phase: Phase;
  uid: string | null;
  held: Held[];
  meta: LocalMeta | null;
  pending: number;
  syncing: boolean;
  online: boolean;
  signedOut: boolean;
  otherAccount: boolean;
  fromDevice: boolean;
  loadingMore: boolean;
  skipped: number;
}

const BOOT_FLUSH_MS = 8000;
const BOOT_QUEUE_WITH_COPY_MS = 8000;
const BOOT_QUEUE_WITHOUT_COPY_MS = 30_000;
const SEND_MS = 30_000;
/** How soon after an answer the outbox is sent: often enough to follow a student live, rarely enough to be cheap. */
const SEND_EVERY_MS = 4000;
const SEND_AFTER_FAILURE_MS = 30_000;
const RETRY_FIRST_MS = 5000;
const RETRY_MAX_MS = 5 * 60_000;

const total = (c: Counts) => c.new + c.learning + c.review;

const realTimer: Timer = { set: (run, ms) => setTimeout(run, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) };

function randomKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // Not a secure context (plain http on a LAN while testing): good enough to tell answers apart.
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export class StudyController {
  private s: Inner = {
    phase: "boot",
    uid: null,
    held: [],
    meta: null,
    pending: 0,
    syncing: false,
    online: true,
    signedOut: false,
    otherAccount: false,
    fromDevice: false,
    loadingMore: false,
    skipped: 0,
  };
  private snap: Snapshot;
  private readonly listeners = new Set<() => void>();
  /** Writes to the store, one after the other, in the order the answers were given. */
  private chain: Promise<unknown> = Promise.resolve();
  private flushing: Promise<Outcome> | null = null;
  private booting: Promise<void> | null = null;
  private timerHandle: unknown = null;
  /** When the planned send is due, on the device's clock. */
  private timerDue = 0;
  private failures = 0;
  /** Answers given on this page and not yet confirmed: what a closing tab can still try to send. */
  private unsent: OfflineAnswer[] = [];
  private typedKey: { cardId: string; key: string } | null = null;
  private wantMore = false;

  constructor(private readonly deps: Deps) {
    this.snap = this.build();
  }

  /* ------------------------------------------------------------------------ */
  /* What the screen reads                                                    */
  /* ------------------------------------------------------------------------ */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snap;

  /** Re-reads the clock for the screen (a card that was waiting for its step may be due now). */
  tick(): void {
    this.emit();
  }

  private device(): number {
    return (this.deps.now ?? Date.now)();
  }

  private serverClock(): number {
    return this.device() + (this.s.meta?.skew ?? 0);
  }

  private view(): Held[] {
    const { deckId } = this.deps;
    return deckId ? this.s.held.filter((h) => h.card.deckId === deckId) : this.s.held;
  }

  private pick(): { held: Held | null; waitingUntil: number | null } {
    const view = this.view();
    const now = this.serverClock();
    const index = nextSlot(view, now);
    if (index >= 0) return { held: view[index] ?? null, waitingUntil: null };
    const later = view.map((h) => h.availableAt).filter((t) => t > now);
    return { held: null, waitingUntil: later.length ? Math.min(...later) : null };
  }

  private build(): Snapshot {
    const { held, waitingUntil } = this.pick();
    const view = this.view();
    const { s } = this;
    return {
      phase: s.phase,
      uid: s.uid,
      card: held?.card ?? null,
      waitingUntil,
      counts: countsOf(view),
      answered: s.meta?.answeredToday ?? 0,
      goal: SRS.streakMinAnswers,
      elsewhere: s.held.length - view.length,
      pending: s.pending,
      syncing: s.syncing,
      online: s.online,
      signedOut: s.signedOut,
      otherAccount: s.otherAccount,
      fromDevice: s.fromDevice,
      persistent: this.deps.store.persistent,
      more: s.meta ? !s.meta.exhausted : false,
      loadingMore: s.loadingMore,
      skipped: s.skipped,
      now: this.serverClock(),
    };
  }

  private emit(): void {
    this.snap = this.build();
    for (const listener of [...this.listeners]) listener();
  }

  private set(patch: Partial<Inner>): void {
    this.s = { ...this.s, ...patch };
    this.emit();
  }

  /** The phase that fits what is held. */
  private settle(): void {
    if (this.s.phase !== "ready" && this.s.phase !== "done") return;
    const phase: Phase = this.view().length ? "ready" : "done";
    if (phase !== this.s.phase) this.s = { ...this.s, phase };
  }

  /* ------------------------------------------------------------------------ */
  /* Boot                                                                     */
  /* ------------------------------------------------------------------------ */

  /** Safe to call twice (React runs effects twice in development). */
  start(): Promise<void> {
    return (this.booting ??= this.boot());
  }

  /** Starts over: the "try again" button of the screen that says the first load needs a connection. */
  restart(): Promise<void> {
    this.booting = null;
    return this.start();
  }

  private async boot(): Promise<void> {
    this.set({ phase: "boot" });
    let uid = this.deps.uidHint?.() ?? null;
    // Twice at most: the second time is for a device whose last student is not the one signed in now.
    for (let attempt = 0; attempt < 2; attempt++) {
      // The server has to know what the device has done before it can say what is left.
      if (uid) await this.flush(uid, BOOT_FLUSH_MS);
      const copy = uid ? await this.deps.store.load(uid) : null;
      const sentAt = this.device();
      let reply: Reply;
      try {
        reply = await this.deps.post({ op: "queue", limit: SRS.prefetch }, { timeoutMs: copy?.held.length ? BOOT_QUEUE_WITH_COPY_MS : BOOT_QUEUE_WITHOUT_COPY_MS });
      } catch (error) {
        if (!(error instanceof Offline)) throw error;
        return this.fromDevice(uid, "offline");
      }
      const receivedAt = this.device();
      if (reply.status === 401) return this.fromDevice(uid, "signedOut");
      if (reply.status === 403 || reply.status === 404) return this.set({ phase: "forbidden", online: true });
      if (reply.status !== 200 || !isQueueResponse(reply.json)) return this.fromDevice(uid, "server");

      const queue = reply.json;
      if (queue.uid !== uid) {
        // The device did not know who this is (first visit, or somebody else is signed in): look at their copy.
        uid = queue.uid;
        if (attempt === 0 && (await this.deps.store.countPending(uid)) > 0) continue;
      }
      this.deps.remember?.(uid);
      return this.fresh(uid, queue, measureSkew(sentAt, receivedAt, queue.serverNow));
    }
  }

  private async fresh(uid: string, queue: { cards: QueueCard[]; answeredToday: number; serverNow: number }, skew: number): Promise<void> {
    const copy = await this.deps.store.load(uid);
    if (copy.pending > 0) {
      // The server did not take everything the device did (it was refused, or failed), so its queue does not know those
      // answers yet. Go on with the device's own queue; sending keeps trying.
      const meta = { ...(copy.meta ?? this.newMeta(uid, queue, skew, 0)), skew };
      this.adopt(uid, { ...copy, meta }, { fromDevice: true, online: true });
      return;
    }
    const held = hold(queue.cards, queue.serverNow);
    const meta: LocalMeta = { ...this.newMeta(uid, queue, skew, held.length), lastAt: copy.meta?.lastAt ?? 0 };
    await this.deps.store.replace(uid, held, meta);
    this.adopt(uid, { held, meta, pending: 0 }, { fromDevice: false, online: true });
  }

  private newMeta(uid: string, queue: { cards: QueueCard[]; answeredToday: number; serverNow: number }, skew: number, nextOrder: number): LocalMeta {
    return { uid, skew, lastAt: 0, exhausted: queue.cards.length < SRS.prefetch, answeredToday: queue.answeredToday, nextOrder, loadedAt: queue.serverNow };
  }

  /** The cards the device kept, when the server cannot be asked (no connection, a ended session, an error). */
  private async fromDevice(uid: string | null, why: "offline" | "signedOut" | "server"): Promise<void> {
    const copy = uid ? await this.deps.store.load(uid) : null;
    if (!uid || !copy?.meta) {
      this.set({ phase: why === "signedOut" ? "signedOut" : "needsInternet", online: why !== "offline", signedOut: why === "signedOut" });
      return;
    }
    this.adopt(uid, copy, { fromDevice: true, online: why !== "offline", signedOut: why === "signedOut" });
  }

  private adopt(uid: string, copy: Restored, extra: Pick<Inner, "fromDevice" | "online"> & { signedOut?: boolean }): void {
    this.s = { ...this.s, uid, held: copy.held, meta: copy.meta, pending: copy.pending, signedOut: false, otherAccount: false, ...extra, phase: "ready" };
    this.settle();
    this.emit();
    if (copy.pending > 0) this.after(0);
    this.maybeTopUp();
  }

  /* ------------------------------------------------------------------------ */
  /* Answering                                                                */
  /* ------------------------------------------------------------------------ */

  /** The student rated the card on the screen. The next card is on the screen at once; the rest happens in the background. */
  rate(rating: Rating, durationMs: number): void {
    const { uid, meta } = this.s;
    const current = this.pick().held;
    if (!uid || !meta || !current || current.card.mode !== "flip") return;

    const at = stamp(this.device(), meta.skew, meta.lastAt);
    const rest = this.s.held.length - 1;
    const { answer, back } = rate(current, rating, { at, durationMs, key: (this.deps.key ?? randomKey)(), rest, exhausted: meta.exhausted });
    const next: LocalMeta = { ...meta, lastAt: at, answeredToday: meta.answeredToday + (isAttentive(answer.durationMs) ? 1 : 0) };

    this.s = { ...this.s, held: this.s.held.filter((h) => h !== current).concat(back ? [back] : []), meta: next, pending: this.s.pending + 1 };
    this.unsent.push(answer);
    this.typedKey = null;
    this.settle();
    this.persist((store) => store.commit(uid, { entry: answer, cardId: current.card.cardId, back, meta: next }));
    this.emit();
    this.afterAnswer(Boolean(answer.last));
  }

  /** A typed answer: only the server can judge it. */
  async typed(text: string, durationMs: number): Promise<TypedResult> {
    const { uid, meta } = this.s;
    const current = this.pick().held;
    if (!uid || !meta || !current || current.card.mode !== "type") return { ok: false, reason: "failed" };
    const { cardId } = current.card;
    // A retry after a lost reply must carry the same key, or the server would count the answer twice.
    if (this.typedKey?.cardId !== cardId) this.typedKey = { cardId, key: (this.deps.key ?? randomKey)() };
    const last = isLast(this.s.held.length - 1, meta.exhausted);

    let reply: Reply;
    try {
      reply = await this.deps.post(
        { op: "typed", cardId, text, durationMs: Math.min(3_600_000, Math.max(0, Math.round(durationMs) || 0)), key: this.typedKey.key, ...(last ? { last: true } : {}) },
        { timeoutMs: 20_000 },
      );
    } catch (error) {
      if (!(error instanceof Offline)) throw error;
      this.set({ online: false });
      return { ok: false, reason: "offline" };
    }
    if (reply.status === 401 || reply.status === 403) {
      this.set({ signedOut: true });
      return { ok: false, reason: "signedOut" };
    }
    if (reply.status !== 200 || !isTypedResponse(reply.json)) return { ok: false, reason: "failed" };

    const verdict = reply.json;
    // The card may have been settled by an earlier try whose answer was lost: nothing to do twice.
    const still = this.s.held.find((h) => h.card.cardId === cardId);
    if (still) {
      const back = afterTyped(still, verdict.next, this.serverClock());
      const next: LocalMeta = { ...meta, answeredToday: meta.answeredToday + (verdict.applied && isAttentive(durationMs) ? 1 : 0) };
      this.s = { ...this.s, held: this.s.held.filter((h) => h !== still).concat(back ? [back] : []), meta: next, online: true };
      this.typedKey = null;
      this.settle();
      this.persist((store) => store.commit(uid, { cardId, back, meta: next }));
      this.emit();
      this.afterAnswer(Boolean(last && !back));
    }
    return { ok: true, correct: verdict.correct, expected: verdict.expected, ...(verdict.extra ? { extra: verdict.extra } : {}) };
  }

  /** Puts the card on the screen aside without answering: it stays due and comes back the next time the student studies. */
  skip(): void {
    const { uid, meta } = this.s;
    const current = this.pick().held;
    if (!uid || !meta || !current) return;
    this.s = { ...this.s, held: this.s.held.filter((h) => h !== current), skipped: this.s.skipped + 1 };
    this.typedKey = null;
    this.settle();
    this.persist((store) => store.drop(uid, current.card.cardId, meta));
    this.emit();
    this.maybeTopUp();
  }

  private afterAnswer(last: boolean): void {
    // The end of the queue is worth telling the server about at once: it is what clears the day for the teacher.
    // While sending keeps failing, a student who is still answering shortens the wait a little, not to nothing.
    const usual = this.failures === 0 ? SEND_EVERY_MS : Math.min(this.backoff(), SEND_AFTER_FAILURE_MS);
    this.after(last || this.s.pending >= SRS.syncBatch ? 0 : usual);
    this.deps.registerSync?.();
    this.maybeTopUp();
  }

  private persist(write: (store: LocalStore) => Promise<void>): void {
    this.chain = this.chain.then(() => write(this.deps.store)).catch(() => {});
  }

  /* ------------------------------------------------------------------------ */
  /* More cards                                                               */
  /* ------------------------------------------------------------------------ */

  private maybeTopUp(): void {
    const { meta } = this.s;
    if (!meta || meta.exhausted || this.s.loadingMore) return;
    // While the queue is long enough nothing is needed; once it runs low, ask before the student reaches the end.
    if (this.view().length > SRS.batch && !this.wantMore) return;
    void this.topUp();
  }

  /** Fetches the next part of the queue, once the server has been told everything the device did. */
  private async topUp(): Promise<void> {
    const { uid } = this.s;
    if (!uid || this.s.loadingMore) return;
    this.wantMore = false;
    this.set({ loadingMore: true });
    try {
      await this.chain;
      const sent = await this.flush(uid, BOOT_FLUSH_MS);
      // The server's idea of what is left must include everything given so far, or it would send cards again.
      if (!sent.ok || (await this.deps.store.countPending(uid)) > 0) return;

      const sentAt = this.device();
      let reply: Reply;
      try {
        reply = await this.deps.post({ op: "queue", limit: SRS.prefetch, exclude: this.s.held.map((h) => h.card.cardId) }, { timeoutMs: BOOT_QUEUE_WITH_COPY_MS });
      } catch (error) {
        if (!(error instanceof Offline)) throw error;
        this.s = { ...this.s, online: false };
        return;
      }
      const receivedAt = this.device();
      if (reply.status !== 200 || !isQueueResponse(reply.json) || reply.json.uid !== uid || !this.s.meta) return;

      const queue = reply.json;
      const known = new Set(this.s.held.map((h) => h.card.cardId));
      const fresh = hold(
        queue.cards.filter((c) => !known.has(c.cardId)),
        queue.serverNow,
        this.s.meta.nextOrder,
      );
      const meta: LocalMeta = { ...this.s.meta, skew: measureSkew(sentAt, receivedAt, queue.serverNow), exhausted: queue.cards.length < SRS.prefetch || fresh.length === 0, nextOrder: this.s.meta.nextOrder + fresh.length };
      this.s = { ...this.s, held: this.s.held.concat(fresh), meta, online: true };
      this.settle();
      this.persist((store) => store.append(uid, fresh, meta));
    } finally {
      this.s = { ...this.s, loadingMore: false };
      this.settle();
      this.emit();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Sending                                                                  */
  /* ------------------------------------------------------------------------ */

  /** Sends what the server has not confirmed. One at a time; the service worker takes the same lock. */
  flush(uid: string | null = this.s.uid, timeoutMs = SEND_MS): Promise<Outcome> {
    if (!uid) return Promise.resolve({ ok: true });
    if (this.flushing) return this.flushing;
    this.set({ syncing: true });
    const run = (async (): Promise<Outcome> => {
      try {
        const guard = this.deps.lock ?? (<T,>(_name: string, work: () => Promise<T>): Promise<T | "busy"> => work());
        const outcome = await guard(lockName(uid), () => this.drain(uid, timeoutMs));
        const result: Outcome = outcome === "busy" ? { ok: false, reason: "busy" } : outcome;
        await this.finishFlush(uid, result);
        return result;
      } finally {
        this.flushing = null;
        this.s = { ...this.s, syncing: false };
        this.emit();
      }
    })();
    this.flushing = run;
    return run;
  }

  /** Sends now, if there is anything to send, and brings the numbers up to date. */
  async flushNow(): Promise<Outcome> {
    this.failures = 0;
    return this.flush();
  }

  private async drain(uid: string, timeoutMs: number): Promise<Outcome> {
    for (;;) {
      await this.chain;
      const batch = await this.deps.store.pending(uid, SRS.syncBatch);
      if (!batch.length) return { ok: true };
      const failure = await this.deliver(uid, batch, timeoutMs);
      if (failure) return { ok: false, reason: failure };
      if (batch.length < SRS.syncBatch) return { ok: true };
    }
  }

  private async deliver(uid: string, batch: OfflineAnswer[], timeoutMs: number): Promise<Failure | null> {
    const keys = batch.map((a) => a.key);
    const sentAt = this.device();
    let reply: Reply;
    try {
      reply = await this.deps.post({ op: "sync", uid, answers: batch }, { timeoutMs });
    } catch (error) {
      if (!(error instanceof Offline)) throw error;
      return "offline";
    }
    const receivedAt = this.device();
    if (reply.status === 401 || reply.status === 403) return "signedOut";
    if (reply.status === 409) return "otherUser";
    if (reply.status === 400) {
      // The server will not take something in this list, and it never will. Find it, and let go of it.
      if (batch.length === 1) {
        await this.confirm(uid, keys);
        return null;
      }
      for (const one of batch) {
        const failure = await this.deliver(uid, [one], timeoutMs);
        if (failure) return failure;
      }
      return null;
    }
    if (reply.status !== 200 || !isSyncResponse(reply.json, keys)) return "server";

    await this.confirm(uid, keys);
    this.learn(uid, reply.json, sentAt, receivedAt);
    return null;
  }

  /** The server has these answers (counted or refused for good): they leave the outbox. */
  private async confirm(uid: string, keys: string[]): Promise<void> {
    await this.deps.store.ack(uid, keys);
    const gone = new Set(keys);
    this.unsent = this.unsent.filter((a) => !gone.has(a.key));
  }

  private learn(uid: string, res: SyncResponse, sentAt: number, receivedAt: number): void {
    const { meta } = this.s;
    if (this.s.uid !== uid || !meta) return;
    let next: LocalMeta = { ...meta, skew: measureSkew(sentAt, receivedAt, res.serverNow) };
    // The device thought it had finished and the server disagrees (a card came back, the teacher added some): ask again.
    if (res.remaining && total(res.remaining) > 0 && !this.view().length) {
      next = { ...next, exhausted: false };
      this.wantMore = true;
    }
    this.s = { ...this.s, meta: next };
  }

  private async finishFlush(uid: string, outcome: Outcome): Promise<void> {
    const pending = await this.deps.store.countPending(uid);
    if (outcome.ok) {
      this.failures = 0;
      this.s = { ...this.s, pending, online: true, signedOut: false, otherAccount: false };
      if (this.wantMore || (!this.view().length && this.s.meta && !this.s.meta.exhausted)) this.maybeTopUp();
      return;
    }
    this.failures += 1;
    const patch: Partial<Inner> = { pending };
    if (outcome.reason === "offline") patch.online = false;
    if (outcome.reason === "signedOut") Object.assign(patch, { signedOut: true, online: true });
    if (outcome.reason === "otherUser") Object.assign(patch, { otherAccount: true, online: true });
    this.s = { ...this.s, ...patch };
    // Not "busy": the service worker is sending and will be done soon, so look again soon. Otherwise back off.
    if (pending > 0) this.after(outcome.reason === "busy" ? SEND_EVERY_MS : this.backoff());
  }

  /** Sends in `ms`, unless a send is already planned sooner. */
  private after(ms: number): void {
    const timer = this.deps.timer ?? realTimer;
    const due = this.device() + ms;
    if (this.timerHandle !== null) {
      if (this.timerDue <= due) return;
      timer.clear(this.timerHandle);
    }
    this.timerDue = due;
    this.timerHandle = timer.set(() => {
      this.timerHandle = null;
      void this.flush();
    }, ms);
  }

  /** How long to wait before trying again after `failures` failures in a row. */
  private backoff(): number {
    return Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 3 ** Math.max(0, this.failures - 1));
  }

  /** The tab is going away: one last try to hand over what this page gave, which the server counts once even if it is sent again later. */
  beacon(): void {
    const { uid } = this.s;
    if (!uid || !this.unsent.length) return;
    this.deps.post({ op: "sync", uid, answers: this.unsent.slice(0, SRS.syncBatch) }, { keepalive: true, timeoutMs: 5000 }).catch(() => {});
  }

  /** Forgets the timers; the screen is gone. */
  stop(): void {
    if (this.timerHandle !== null) (this.deps.timer ?? realTimer).clear(this.timerHandle);
    this.timerHandle = null;
  }

  /** Called when the connection comes back, or the tab is shown again. */
  resume(): void {
    this.failures = 0;
    this.s = { ...this.s, online: true };
    this.emit();
    if (this.s.uid) void this.flush();
  }

  /** The browser says the connection is gone. */
  lost(): void {
    this.set({ online: false });
  }
}
