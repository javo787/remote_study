// Keeps a student's answers on their way to the server over a bad connection. Ported from javo787/active_study.
// No React in here, so the debounce, the retries and the "never lose an answer" rules can be tested on their own.

export type SaveState = 'saved' | 'saving' | 'offline';

export const SAVE_DEBOUNCE_MS = 800;
/** Typing without a pause still saves this often. */
export const SAVE_MAX_WAIT_MS = 5000;
/** Waits before each retry of a failed write: the same 2 s, doubling, 4 times as the choice answers use. */
export const SAVE_RETRY_MS: readonly number[] = [2000, 4000, 8000, 16000];

export interface SaverOptions {
  /** Writes one answer. Must reject when the write failed. */
  write: (questionId: string, text: string) => Promise<unknown>;
  /** Called when the overall state changes. */
  onState: (state: SaveState) => void;
  debounceMs?: number;
  maxWaitMs?: number;
  retryDelaysMs?: readonly number[];
}

/**
 * Keeps typed answers on their way to the database.
 *
 * - Typing is saved after a short pause (and at least every few seconds while typing goes on), one write per question.
 * - A write always sends the LATEST text of its question, read when it starts, never a copy made earlier: a retry of
 *   an old write cannot put old text over newer text.
 * - A failed write is retried with growing waits; after the last retry the state is `offline` until the student types
 *   again or `retryNow()` is called (the browser came back online).
 * - `flush()` writes whatever is waiting right now (moving to another question, opening the navigator).
 * - `pause()` / `resume()` stop and restart the writing around the final submit, which carries the whole text itself.
 */
export class AnswerSaver {
  private readonly latest = new Map<string, string>();
  private readonly saved = new Map<string, string>();
  private readonly dirtySince = new Map<string, number>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly inflight = new Set<string>();
  private readonly failures = new Map<string, number>();
  private readonly gaveUp = new Set<string>();
  private paused = false;
  private disposed = false;
  private state: SaveState = 'saved';

  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly retryDelaysMs: readonly number[];

  constructor(private readonly options: SaverOptions) {
    this.debounceMs = options.debounceMs ?? SAVE_DEBOUNCE_MS;
    this.maxWaitMs = options.maxWaitMs ?? SAVE_MAX_WAIT_MS;
    this.retryDelaysMs = options.retryDelaysMs ?? SAVE_RETRY_MS;
  }

  /** Text that is already in the database (restored from the attempt): known as saved, not written again. */
  seed(texts: Record<string, string> | undefined): void {
    for (const [id, text] of Object.entries(texts ?? {})) {
      this.latest.set(id, text);
      this.saved.set(id, text);
    }
  }

  /** The student typed. */
  change(id: string, text: string): void {
    if (this.disposed) return;
    this.latest.set(id, text);
    this.failures.delete(id);
    this.gaveUp.delete(id);

    if (text === this.saved.get(id) && !this.inflight.has(id)) {
      // Typed back to what is already saved: nothing to write.
      this.clearTimer(id);
      this.dirtySince.delete(id);
    } else {
      if (!this.dirtySince.has(id)) this.dirtySince.set(id, Date.now());
      const waited = Date.now() - (this.dirtySince.get(id) ?? Date.now());
      this.schedule(id, Math.max(0, Math.min(this.debounceMs, this.maxWaitMs - waited)));
    }
    this.emit();
  }

  /** Write everything that is waiting now. Resolves when those writes have settled (done or failed). */
  async flush(): Promise<void> {
    if (this.disposed || this.paused) return;
    const ids = this.dirty();
    ids.forEach(id => this.clearTimer(id));
    await Promise.all(ids.map(id => this.run(id)));
  }

  /** The browser is online again: give the writes that gave up, or are waiting for a retry, another go at once. */
  retryNow(): void {
    if (this.disposed) return;
    for (const id of this.dirty()) {
      if (this.gaveUp.has(id) || this.failures.has(id)) {
        this.failures.delete(id);
        this.gaveUp.delete(id);
        this.schedule(id, 0);
      }
    }
    this.emit();
  }

  /** Stop writing (the final update is about to carry everything). A write already sent cannot be taken back. */
  pause(): void {
    this.paused = true;
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
  }

  /** The final update failed and the exam goes on: start writing again. */
  resume(): void {
    if (this.disposed) return;
    this.paused = false;
    this.dirty().forEach(id => this.schedule(id, 0));
    this.emit();
  }

  dispose(): void {
    this.disposed = true;
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
  }

  hasPending(): boolean {
    return this.dirty().length > 0;
  }

  getState(): SaveState {
    return this.state;
  }

  private dirty(): string[] {
    return Array.from(this.latest.keys()).filter(id => this.latest.get(id) !== this.saved.get(id));
  }

  private clearTimer(id: string): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(id);
  }

  private schedule(id: string, delay: number): void {
    this.clearTimer(id);
    if (this.paused || this.disposed) return;
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        void this.run(id);
      }, delay),
    );
  }

  private async run(id: string): Promise<void> {
    if (this.disposed || this.paused) return;
    // One write per question at a time; whatever was typed meanwhile is written when this one has settled.
    if (this.inflight.has(id)) return;

    const text = this.latest.get(id);
    if (text === undefined || text === this.saved.get(id)) {
      this.dirtySince.delete(id);
      this.emit();
      return;
    }

    this.inflight.add(id);
    // The "typing without a pause" clock starts again with this write; whatever is typed while it is on its way
    // starts the next one. (Left running, every key after the first 5 seconds would make its own write.)
    this.dirtySince.delete(id);
    let ok = true;
    try {
      await this.options.write(id, text);
      this.saved.set(id, text);
      this.failures.delete(id);
    } catch {
      ok = false;
    }
    this.inflight.delete(id);
    if (this.disposed) return;

    if (!ok) {
      const failed = (this.failures.get(id) ?? 0) + 1;
      this.failures.set(id, failed);
      if (failed <= this.retryDelaysMs.length) this.schedule(id, this.retryDelaysMs[failed - 1]);
      else this.gaveUp.add(id);
    } else if (this.latest.get(id) !== this.saved.get(id)) {
      // Typed while the write was on its way.
      if (!this.timers.has(id)) this.schedule(id, this.debounceMs);
    } else {
      this.dirtySince.delete(id);
    }
    this.emit();
  }

  private emit(): void {
    const dirty = this.dirty();
    const next: SaveState = dirty.length === 0 ? 'saved' : dirty.some(id => this.gaveUp.has(id)) ? 'offline' : 'saving';
    if (next === this.state) return;
    this.state = next;
    this.options.onState(next);
  }
}
