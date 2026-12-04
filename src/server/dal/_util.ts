import "server-only";
import { addDays, dayKey, todayKey } from "@/lib/date";

/** The last `n` calendar days (oldest → today) as YYYY-MM-DD keys. */
export function recentDayKeys(n: number): string[] {
  const t = todayKey();
  return Array.from({ length: n }, (_, i) => addDays(t, i - (n - 1)));
}

export function countByDay(keys: string[], instants: string[]): number[] {
  const index = new Map(keys.map((k, i) => [k, i]));
  const out = keys.map(() => 0);
  for (const iso of instants) {
    const i = index.get(dayKey(new Date(iso)));
    if (i !== undefined) out[i]! += 1;
  }
  return out;
}

export function sumByDay(keys: string[], rows: Array<{ at: string; value: number }>): number[] {
  const index = new Map(keys.map((k, i) => [k, i]));
  const out = keys.map(() => 0);
  for (const r of rows) {
    const i = index.get(dayKey(new Date(r.at)));
    if (i !== undefined) out[i]! += r.value;
  }
  return out;
}

/** % change of the last 7 days vs the 7 before. `null` when there is no baseline. */
export function weeklyDelta(instants: string[], now = Date.now()): { current: number; previous: number; pct: number | null } {
  const week = 7 * 86400_000;
  let current = 0;
  let previous = 0;
  for (const iso of instants) {
    const age = now - new Date(iso).getTime();
    if (age < 0) continue;
    if (age <= week) current++;
    else if (age <= 2 * week) previous++;
  }
  return { current, previous, pct: previous === 0 ? null : Math.round(((current - previous) / previous) * 100) };
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Case-insensitive "contains" filter value for Mongo `$regex`. */
export const containsRegex = (q: string) => ({ $regex: q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" });
