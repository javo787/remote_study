import { describe, expect, it } from "vitest";
import { formatInterval, intervalLabel } from "./format";

const units = { min: "min", h: "h", d: "d", mo: "mo", y: "y" } as const;
const DAY = 86_400;

describe("intervalLabel", () => {
  it("shows the learning steps in minutes, and anything under a minute as less than one", () => {
    expect(intervalLabel(0)).toEqual({ value: 1, unit: "min", under: true });
    expect(intervalLabel(59)).toEqual({ value: 1, unit: "min", under: true });
    expect(intervalLabel(60)).toEqual({ value: 1, unit: "min" });
    expect(intervalLabel(600)).toEqual({ value: 10, unit: "min" });
    expect(intervalLabel(-5)).toEqual({ value: 1, unit: "min", under: true });
  });

  it("moves up through hours, days, months and years", () => {
    expect(intervalLabel(3600)).toEqual({ value: 1, unit: "h" });
    expect(intervalLabel(5 * 3600)).toEqual({ value: 5, unit: "h" });
    expect(intervalLabel(DAY)).toEqual({ value: 1, unit: "d" });
    expect(intervalLabel(4 * DAY)).toEqual({ value: 4, unit: "d" });
    expect(intervalLabel(30 * DAY)).toEqual({ value: 30, unit: "d" });
    expect(intervalLabel(45 * DAY)).toEqual({ value: 1.5, unit: "mo" });
    expect(intervalLabel(180 * DAY)).toEqual({ value: 5.9, unit: "mo" });
    expect(intervalLabel(400 * DAY)).toEqual({ value: 1.1, unit: "y" });
  });
});

describe("formatInterval", () => {
  it("puts the words of the language next to the number", () => {
    expect(formatInterval(600, units)).toBe("10 min");
    expect(formatInterval(10, units)).toBe("< 1 min");
    expect(formatInterval(3 * DAY, { ...units, d: "дн" })).toBe("3 дн");
  });
});
