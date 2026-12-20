import { describe, expect, it } from "vitest";
import { lessonReadyAt, minWatchMinutes, waitMinutes } from "./pace";

describe("pace of a lesson", () => {
  it("asks for half the lesson, at least a minute, at most 25 minutes", () => {
    expect(minWatchMinutes(30)).toBe(15);
    expect(minWatchMinutes(5)).toBe(3);
    expect(minWatchMinutes(0)).toBe(1);
    expect(minWatchMinutes(180)).toBe(25);
  });
  it("counts from the moment the lesson became current", () => {
    const since = "2026-12-17T10:00:00.000Z";
    const ready = lessonReadyAt(since, 40);
    expect(new Date(ready).toISOString()).toBe("2026-12-17T10:20:00.000Z");
    expect(waitMinutes(ready, Date.parse(since))).toBe(20);
    expect(waitMinutes(ready, Date.parse(since) + 19 * 60_000 + 1)).toBe(1);
    expect(waitMinutes(ready, ready)).toBe(0);
    expect(waitMinutes(ready, ready + 60_000)).toBe(0);
  });
});
