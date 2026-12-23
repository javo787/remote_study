import { describe, expect, it } from "vitest";
import { isDue, isMastered, emptyMemory, previewIntervals, review } from "./scheduler";
import { RATINGS, STATE, type CardMemory } from "./types";

const MIN = 60_000;
const DAY = 86_400_000;
const at = (iso: string) => new Date(iso);

/** A new card answered "Good" twice, ten minutes apart: it has left the learning steps. */
function graduated(start: Date): { memory: CardMemory; now: Date } {
  const first = review(emptyMemory(start), 3, start);
  const later = new Date(start.getTime() + 10 * MIN);
  return { memory: review(first, 3, later), now: later };
}

describe("a new card", () => {
  const now = at("2026-03-02T10:00:00Z");
  const fresh = emptyMemory(now);

  it("starts as new and unseen", () => {
    expect(fresh.state).toBe(STATE.new);
    expect(fresh.reps).toBe(0);
    expect(fresh.lastReview).toBeUndefined();
  });

  it("offers the learning steps: again in a minute, good in ten, easy skips them", () => {
    const [again, hard, good, easy] = previewIntervals(fresh, now);
    expect(again).toBe(60);
    expect(good).toBe(600);
    expect(hard).toBeGreaterThanOrEqual(again);
    expect(hard).toBeLessThanOrEqual(good);
    expect(easy).toBeGreaterThanOrEqual(DAY / 1000);
  });

  it("moves to learning after Good and comes back in ten minutes", () => {
    const next = review(fresh, 3, now);
    expect(next.state).toBe(STATE.learning);
    expect(Date.parse(next.due) - now.getTime()).toBe(10 * MIN);
    expect(next.reps).toBe(1);
    expect(next.lastReview).toBe(now.toISOString());
  });

  it("is learned for days after Good twice", () => {
    const { memory } = graduated(now);
    expect(memory.state).toBe(STATE.review);
    expect(memory.scheduledDays).toBeGreaterThanOrEqual(1);
    expect(memory.stability).toBeGreaterThan(0);
  });
});

describe("a card in review", () => {
  const start = at("2026-03-02T10:00:00Z");
  const { memory, now } = graduated(start);
  const due = new Date(Date.parse(memory.due) + 2 * 3_600_000);

  it("promises longer waits for better answers", () => {
    const [again, hard, good, easy] = previewIntervals(memory, due);
    expect(again).toBeLessThan(hard);
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
  });

  it("does exactly what the button promised", () => {
    for (const rating of RATINGS) {
      const promised = previewIntervals(memory, due)[rating - 1]!;
      const result = review(memory, rating, due);
      expect(Math.round((Date.parse(result.due) - due.getTime()) / 1000)).toBe(promised);
    }
  });

  it("goes to relearning when forgotten, and counts the lapse", () => {
    const forgot = review(memory, 1, due);
    expect(forgot.state).toBe(STATE.relearning);
    expect(forgot.lapses).toBe(memory.lapses + 1);
    expect(Date.parse(forgot.due) - due.getTime()).toBe(10 * MIN);
  });

  it("stretches the interval when remembered", () => {
    const good = review(memory, 3, due);
    expect(good.state).toBe(STATE.review);
    expect(good.scheduledDays).toBeGreaterThan(memory.scheduledDays);
  });

  it("stops stretching the interval at the maximum", () => {
    let m = memory;
    let t = due;
    for (let i = 0; i < 25; i++) {
      m = review(m, 4, t);
      t = new Date(Date.parse(m.due));
    }
    // ts-fsrs keeps Hard < Good < Easy even at the cap, so Easy can end up two days past it.
    expect(m.scheduledDays).toBeGreaterThanOrEqual(180);
    expect(m.scheduledDays).toBeLessThanOrEqual(182);
  });

  it("is not changed by looking at it", () => {
    const copy = structuredClone(memory);
    previewIntervals(memory, now);
    expect(memory).toEqual(copy);
  });
});

describe("what is due today", () => {
  const evening = at("2026-03-02T15:00:00Z"); // 20:00 in Dushanbe, study day 2 March

  it("includes a review card due later the same study day, even after midnight", () => {
    expect(isDue({ state: STATE.review, due: "2026-03-02T16:00:00Z" }, evening)).toBe(true);
    expect(isDue({ state: STATE.review, due: "2026-03-02T23:30:00Z" }, evening)).toBe(true); // 04:30 on the 3rd, before the day changes
  });

  it("leaves a card for the next study day, which starts at 05:00 local (00:00 UTC)", () => {
    expect(isDue({ state: STATE.review, due: "2026-03-03T00:00:00Z" }, evening)).toBe(false);
    expect(isDue({ state: STATE.review, due: "2026-03-04T10:00:00Z" }, evening)).toBe(false);
  });

  it("is due from the first minute of its study day", () => {
    const early = at("2026-03-03T00:05:00Z"); // 05:05 local
    expect(isDue({ state: STATE.review, due: "2026-03-03T10:00:00Z" }, early)).toBe(true);
  });

  it("shows a learning card inside the learn-ahead window and not beyond it", () => {
    expect(isDue({ state: STATE.learning, due: new Date(evening.getTime() + 19 * MIN).toISOString() }, evening)).toBe(true);
    expect(isDue({ state: STATE.relearning, due: new Date(evening.getTime() + 25 * MIN).toISOString() }, evening)).toBe(false);
    expect(isDue({ state: STATE.learning, due: new Date(evening.getTime() - DAY).toISOString() }, evening)).toBe(true);
  });
});

describe("mastered", () => {
  it("means it will not be asked for three weeks", () => {
    expect(isMastered({ state: STATE.review, scheduledDays: 21 })).toBe(true);
    expect(isMastered({ state: STATE.review, scheduledDays: 20 })).toBe(false);
    expect(isMastered({ state: STATE.relearning, scheduledDays: 60 })).toBe(false);
  });
});
