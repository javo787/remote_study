import { describe, expect, it } from "vitest";
import { average, bandOf, trendOf } from "./progress";

describe("progress helpers", () => {
  it("averages to a whole percent and says nothing about no results", () => {
    expect(average([])).toBeNull();
    expect(average([50, 75])).toBe(63);
  });

  it("colours a result by band", () => {
    expect([100, 80, 79, 50, 49, 0].map(bandOf)).toEqual(["good", "good", "mid", "mid", "low", "low"]);
  });

  it("does not call a trend from fewer than three results", () => {
    expect(trendOf([])).toBeNull();
    expect(trendOf([40, 90])).toBeNull();
  });

  it("compares the last two results with the ones before them", () => {
    expect(trendOf([33, 67, 100])).toBe("up");
    expect(trendOf([90, 80, 40, 30])).toBe("down");
    expect(trendOf([60, 70, 65, 68])).toBe("flat");
    // A single bad day inside a good run is not a slide: only the last two weigh against the three before.
    expect(trendOf([90, 92, 88, 91, 80])).toBe("flat");
  });
});
