// Small pure helpers for reading a student's results over time. No I/O, so they are easy to test and safe anywhere.

export type Trend = "up" | "down" | "flat";
export type Band = "good" | "mid" | "low";

/** A change of at least this many points between "now" and "before" counts as a trend. */
export const TREND_STEP = 10;

export const average = (values: readonly number[]): number | null => (values.length ? Math.round(values.reduce((n, v) => n + v, 0) / values.length) : null);

/**
 * Where a student is heading, from their results in time order (percent, oldest first): the last two results against the
 * up to three before them. Fewer than three results say nothing yet, so the answer is `null` rather than a guess.
 */
export function trendOf(percents: readonly number[]): Trend | null {
  if (percents.length < 3) return null;
  const recent = percents.slice(-2);
  const before = percents.slice(Math.max(0, percents.length - 5), -2);
  const diff = (average(recent) ?? 0) - (average(before) ?? 0);
  return diff >= TREND_STEP ? "up" : diff <= -TREND_STEP ? "down" : "flat";
}

/** A result as a colour band: 80 and up is good, 50 and up is middling, the rest needs attention. */
export const bandOf = (percent: number): Band => (percent >= 80 ? "good" : percent >= 50 ? "mid" : "low");
