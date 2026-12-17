/**
 * How long until a card comes back, as the answer buttons show it ("10 min", "3 d", "1.5 mo"), in units the screen
 * puts words to. Like Anki: a minute is the smallest step, and anything under it is "< 1 min".
 */
export type IntervalUnit = "min" | "h" | "d" | "mo" | "y";

export interface IntervalLabel {
  value: number;
  unit: IntervalUnit;
  /** The real wait is shorter than `value` says: "< 1 min". */
  under?: true;
}

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;
const MONTH = 30.4375 * DAY;
const YEAR = 365.25 * DAY;

/** One decimal while the number is small, none once it is not worth it: "1.5", "12". */
const tidy = (n: number): number => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n));

export function intervalLabel(seconds: number): IntervalLabel {
  const s = Math.max(0, seconds);
  if (s < MINUTE) return { value: 1, unit: "min", under: true };
  if (s < HOUR) return { value: Math.round(s / MINUTE), unit: "min" };
  if (s < DAY) return { value: Math.round(s / HOUR), unit: "h" };
  if (s < 31 * DAY) return { value: Math.round(s / DAY), unit: "d" };
  if (s < YEAR) return { value: tidy(s / MONTH), unit: "mo" };
  return { value: tidy(s / YEAR), unit: "y" };
}

/** "10 min", "< 1 min", "3 d", with the words of the language. */
export function formatInterval(seconds: number, units: Readonly<Record<IntervalUnit, string>>): string {
  const { value, unit, under } = intervalLabel(seconds);
  return `${under ? "< " : ""}${value} ${units[unit]}`;
}
