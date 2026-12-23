import { describe, expect, it } from "vitest";
import { STATE } from "./types";
import { sumCounts, tally, todayStatus, totalOf, type StateLite } from "./tally";

const AT = new Date("2026-03-02T15:00:00Z"); // 20:00 in Dushanbe, study day 2 March
const iso = (ms: number) => new Date(AT.getTime() + ms).toISOString();
const MIN = 60_000;
const DAY = 86_400_000;

const review = (id: string, dueMs: number, scheduledDays = 5): StateLite => ({ cardId: id, state: STATE.review, due: iso(dueMs), scheduledDays });
const learning = (id: string, dueMs: number): StateLite => ({ cardId: id, state: STATE.learning, due: iso(dueMs), scheduledDays: 0 });

const deck = { newPerDay: 10, reviewsPerDay: 100, cardCount: 40 };

describe("tally", () => {
  it("counts what is due, what is new and what the student already knows", () => {
    const states = [review("a", -DAY), review("b", 2 * DAY), review("c", -MIN, 30), learning("d", 5 * MIN), learning("e", 3 * DAY)];
    const t = tally(deck, states, undefined, AT);
    expect(t.seen).toBe(5);
    expect(t.mastered).toBe(1);
    expect(t.left).toEqual({ new: 10, learning: 1, review: 2 });
  });

  it("puts the longest overdue first", () => {
    const t = tally(deck, [review("late", -MIN), review("later", -3 * DAY), learning("b", 8 * MIN), learning("a", MIN)], undefined, AT);
    expect(t.reviews.map((s) => s.cardId)).toEqual(["later", "late"]);
    expect(t.learning.map((s) => s.cardId)).toEqual(["a", "b"]);
  });

  it("stops introducing new cards at the daily limit, counting what was met today", () => {
    expect(tally(deck, [], { newCards: 4, reviews: 0 }, AT).newLeft).toBe(6);
    expect(tally(deck, [], { newCards: 10, reviews: 0 }, AT).newLeft).toBe(0);
    expect(tally(deck, [], { newCards: 14, reviews: 0 }, AT).newLeft).toBe(0);
  });

  it("never offers more new cards than the deck has left", () => {
    const states = Array.from({ length: 37 }, (_, i) => review(`k${i}`, 30 * DAY));
    expect(tally(deck, states, undefined, AT).newLeft).toBe(3);
    expect(tally({ ...deck, cardCount: 20 }, states, undefined, AT).newLeft).toBe(0);
  });

  it("limits repeats per day, but not the learning steps", () => {
    const states = [review("a", -3 * DAY), review("b", -2 * DAY), review("c", -DAY), learning("l", 0)];
    const t = tally({ ...deck, reviewsPerDay: 2 }, states, { newCards: 0, reviews: 1 }, AT);
    expect(t.reviewsDue).toBe(3);
    expect(t.reviews.map((s) => s.cardId)).toEqual(["a"]);
    expect(t.left).toEqual({ new: 10, learning: 1, review: 1 });
  });

  it("has nothing left for a student who has done it all", () => {
    const states = Array.from({ length: 40 }, (_, i) => review(`k${i}`, 3 * DAY));
    expect(totalOf(tally(deck, states, { newCards: 0, reviews: 5 }, AT).left)).toBe(0);
  });
});

describe("todayStatus", () => {
  it("tells apart done, started, not started and nothing to do", () => {
    expect(todayStatus(0, 12)).toBe("done");
    expect(todayStatus(5, 12)).toBe("started");
    expect(todayStatus(5, 0)).toBe("idle");
    expect(todayStatus(0, 0)).toBe("none");
  });
});

describe("sumCounts", () => {
  it("adds decks together", () => {
    expect(sumCounts([{ new: 1, learning: 2, review: 3 }, { new: 10, learning: 0, review: 4 }])).toEqual({ new: 11, learning: 2, review: 7 });
    expect(sumCounts([])).toEqual({ new: 0, learning: 0, review: 0 });
  });
});
