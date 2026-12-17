import { describe, expect, it } from "vitest";
import { replayTimes } from "./replay";
import { SRS } from "./types";

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const DAY = 86_400_000;

describe("replayTimes", () => {
  it("keeps honest times as they are", () => {
    const times = [NOW - 3 * DAY, NOW - 2 * DAY, NOW - 60_000];
    expect(replayTimes(times, NOW)).toEqual(times);
  });

  it("never dates an answer in the future", () => {
    expect(replayTimes([NOW + 5 * 60_000, NOW + 10 * 60_000], NOW)).toEqual([NOW, NOW]);
  });

  it("dates a very old answer the longest allowed time back", () => {
    const floor = NOW - SRS.maxOfflineDays * DAY;
    expect(replayTimes([NOW - 30 * DAY, NOW - 20 * DAY, NOW - 6 * DAY], NOW)).toEqual([floor, floor, NOW - 6 * DAY]);
  });

  it("never lets an answer come before the one given earlier (a clock that stepped back)", () => {
    expect(replayTimes([NOW - 3000, NOW - 9000, NOW - 1000], NOW)).toEqual([NOW - 3000, NOW - 3000, NOW - 1000]);
  });

  it("treats a time that is not a number as now", () => {
    expect(replayTimes([Number.NaN, Number.POSITIVE_INFINITY], NOW)).toEqual([NOW, NOW]);
  });

  it("rounds to whole milliseconds and handles an empty list", () => {
    expect(replayTimes([NOW - 1000.6], NOW)).toEqual([NOW - 1001]);
    expect(replayTimes([], NOW)).toEqual([]);
  });
});
