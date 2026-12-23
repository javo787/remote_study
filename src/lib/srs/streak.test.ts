import { describe, expect, it } from "vitest";
import { keepsStreak, streakOf, type DayTotals } from "./streak";

const days = (entries: Record<string, DayTotals>) => new Map(Object.entries(entries));
const TODAY = "2026-03-10";

describe("keepsStreak", () => {
  it("needs ten answers or a cleared queue", () => {
    expect(keepsStreak({ answers: 10, cleared: false })).toBe(true);
    expect(keepsStreak({ answers: 9, cleared: false })).toBe(false);
    expect(keepsStreak({ answers: 3, cleared: true })).toBe(true);
    expect(keepsStreak(undefined)).toBe(false);
  });
});

describe("streakOf", () => {
  it("counts consecutive days ending today", () => {
    const result = streakOf(days({ "2026-03-10": { answers: 12, cleared: false }, "2026-03-09": { answers: 30, cleared: true }, "2026-03-08": { answers: 10, cleared: false } }), TODAY);
    expect(result).toEqual({ days: 3, todayCounts: true });
  });

  it("is not broken by a day that is still going: yesterday's streak holds until tonight", () => {
    const result = streakOf(days({ "2026-03-10": { answers: 2, cleared: false }, "2026-03-09": { answers: 15, cleared: false }, "2026-03-08": { answers: 15, cleared: false } }), TODAY);
    expect(result).toEqual({ days: 2, todayCounts: false });
  });

  it("stops at the first day that did not count", () => {
    const result = streakOf(days({ "2026-03-10": { answers: 10, cleared: false }, "2026-03-09": { answers: 4, cleared: false }, "2026-03-08": { answers: 40, cleared: false } }), TODAY);
    expect(result.days).toBe(1);
  });

  it("is zero after a missed day", () => {
    expect(streakOf(days({ "2026-03-08": { answers: 40, cleared: true } }), TODAY)).toEqual({ days: 0, todayCounts: false });
  });

  it("is zero for somebody who never studied", () => {
    expect(streakOf(new Map(), TODAY)).toEqual({ days: 0, todayCounts: false });
  });
});
