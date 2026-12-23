import { describe, expect, it } from "vitest";
import { afterTyped, buttonsFor, countsOf, hold, isAttentive, isLast, measureSkew, rate, stamp, type Held } from "./local";
import { emptyMemory, previewIntervals, review } from "./scheduler";
import { SRS, STATE, type QueueCard } from "./types";

const MIN = 60_000;
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 2, 2, 9, 0, 0);

const card = (over: Partial<QueueCard> = {}): QueueCard => ({
  cardId: "c1",
  deckId: "d1",
  deckTitle: "Words",
  mode: "flip",
  kind: "new",
  front: "w1",
  back: "a1",
  dueIn: 0,
  intervals: [60, 360, 600, 86_400],
  ...over,
});
const held = (over: Partial<QueueCard> = {}, order = 0): Held => ({ card: card(over), order, availableAt: 0 });
const input = (over: Partial<Parameters<typeof rate>[2]> = {}) => ({ at: T0, durationMs: 4000, key: "k1", rest: 3, exhausted: true, ...over });

describe("hold", () => {
  it("keeps the server's order, and times learning cards from the moment the server cut the queue", () => {
    const slots = hold([card({ cardId: "a", kind: "learning", dueIn: 90 }), card({ cardId: "b" }), card({ cardId: "c", kind: "learning", dueIn: 0 })], T0, 10);
    expect(slots.map((s) => [s.card.cardId, s.order, s.availableAt])).toEqual([
      ["a", 10, T0 + 90_000],
      ["b", 11, 0],
      ["c", 12, 0],
    ]);
  });
});

describe("countsOf", () => {
  it("counts the cards of each kind", () => {
    const slots = hold([card({ kind: "new" }), card({ kind: "new" }), card({ kind: "learning" }), card({ kind: "review" })], T0);
    expect(countsOf(slots)).toEqual({ new: 2, learning: 1, review: 1 });
    expect(countsOf([])).toEqual({ new: 0, learning: 0, review: 0 });
  });
});

describe("rate", () => {
  it("schedules a new card like the server does: Good puts it on a ten-minute step and it comes back today", () => {
    const { answer, back } = rate(held({}, 4), 3, input());
    expect(answer).toEqual({ key: "k1", cardId: "c1", rating: 3, durationMs: 4000, at: T0 });
    expect(back).toMatchObject({ order: 4, availableAt: T0 + 10 * MIN });
    expect(back!.card).toMatchObject({ kind: "learning", dueIn: 600 });
    expect(back!.card.memory).toEqual(review(emptyMemory(new Date(T0)), 3, new Date(T0)));
    expect(back!.card.intervals).toEqual(previewIntervals(back!.card.memory!, new Date(T0)));
  });

  it("sends Easy on a new card away for days: it is done for today", () => {
    const { back } = rate(held(), 4, input());
    expect(back).toBeNull();
  });

  it("goes on from the memory the server sent: the second step graduates the card", () => {
    const first = rate(held(), 3, input());
    const second = rate(first.back!, 3, input({ at: T0 + 10 * MIN, key: "k2" }));
    expect(second.back).toBeNull();
    expect(second.answer).toMatchObject({ key: "k2", at: T0 + 10 * MIN });
  });

  it("brings a forgotten review card back today, as a learning one", () => {
    const graduated = review(review(emptyMemory(new Date(T0)), 3, new Date(T0)), 3, new Date(T0 + 10 * MIN));
    const when = Date.parse(graduated.due) + MIN;
    const { back } = rate(held({ kind: "review", memory: graduated }), 1, input({ at: when }));
    expect(back!.card.kind).toBe("learning");
    expect(back!.card.memory).toMatchObject({ state: STATE.relearning, lapses: 1 });
    expect(back!.availableAt).toBe(when + 10 * MIN);
  });

  it("claims the queue is finished only when nothing else is waiting and the server has no more", () => {
    expect(rate(held(), 4, input({ rest: 0, exhausted: true })).answer.last).toBe(true);
    expect(rate(held(), 4, input({ rest: 1, exhausted: true })).answer.last).toBeUndefined();
    expect(rate(held(), 4, input({ rest: 0, exhausted: false })).answer.last).toBeUndefined();
    // A card that comes back is not the end.
    expect(rate(held(), 1, input({ rest: 0, exhausted: true })).answer.last).toBeUndefined();
  });

  it("only ever keeps an answer the server will accept", () => {
    expect(rate(held(), 3, input({ durationMs: 9_999_999 })).answer.durationMs).toBe(3_600_000);
    expect(rate(held(), 3, input({ durationMs: -20 })).answer.durationMs).toBe(0);
    expect(rate(held(), 3, input({ durationMs: Number.NaN })).answer.durationMs).toBe(0);
    expect(rate(held(), 3, input({ durationMs: 1234.6 })).answer.durationMs).toBe(1235);
  });

  it("does not change the card it was given", () => {
    const before = held();
    const copy = structuredClone(before);
    rate(before, 3, input());
    expect(before).toEqual(copy);
  });
});

describe("afterTyped", () => {
  it("brings a card back today when the server says it is due soon, and sends it away when it is not", () => {
    const typed = held({ mode: "type" }, 2);
    const soon = afterTyped(typed, { dueIn: 60, intervals: [60, 60, 600, 86_400] }, T0);
    expect(soon).toMatchObject({ order: 2, availableAt: T0 + 60_000 });
    expect(soon!.card).toMatchObject({ kind: "learning", dueIn: 60 });
    expect(afterTyped(typed, { dueIn: 3 * 86_400, intervals: [60, 600, 86_400, 345_600] }, T0)).toBeNull();
    expect(afterTyped(typed, { dueIn: SRS.learnAheadMs / 1000, intervals: [1, 1, 1, 1] }, T0)).not.toBeNull();
  });
});

describe("the rest", () => {
  it("shows what each button does, from the card's own memory", () => {
    expect(buttonsFor(card(), T0)).toEqual(previewIntervals(emptyMemory(new Date(T0)), new Date(T0)));
    const memory = review(emptyMemory(new Date(T0)), 3, new Date(T0));
    expect(buttonsFor(card({ memory }), T0 + 5 * MIN)).toEqual(previewIntervals(memory, new Date(T0 + 5 * MIN)));
  });

  it("calls an answer careful when the card was on the screen long enough", () => {
    expect(isAttentive(SRS.rushedMs)).toBe(true);
    expect(isAttentive(SRS.rushedMs - 1)).toBe(false);
  });

  it("says the queue is finished only for an empty, complete one", () => {
    expect(isLast(0, true)).toBe(true);
    expect(isLast(0, false)).toBe(false);
    expect(isLast(2, true)).toBe(false);
  });

  it("measures the device clock against the server's with half the round trip", () => {
    // The request left at 1000 and the answer came at 1400 by the device; the server said 51_300 in between (about 1200).
    expect(measureSkew(1000, 1400, 51_300)).toBe(50_100);
    expect(measureSkew(5000, 5000, 5000)).toBe(0);
  });

  it("stamps answers on the server's clock, never going back", () => {
    expect(stamp(1000, 50_000, 0)).toBe(51_000);
    expect(stamp(1000, 50_000, 51_000)).toBe(51_001); // the same millisecond twice
    expect(stamp(500, 50_000, 51_000)).toBe(51_001); // the device clock stepped back
    expect(stamp(DAY, -DAY, 0)).toBe(1); // a time of zero still moves on from the one before
  });
});
