/**
 * Stands in for `src/lib/date.ts` inside the app (see metro.config.js). The site asks `Intl` for the time in
 * Asia/Dushanbe; on phones `Intl` varies, and Tajikistan and Uzbekistan are UTC+5 all year, so plain arithmetic does.
 * Only what the shared scheduling code and the screens use is here. `test/date.test.ts` holds it to the site's answers.
 */
const OFFSET = 5 * 3_600_000;

export const dayKey = (date: Date): string => new Date(date.getTime() + OFFSET).toISOString().slice(0, 10);

export function addDays(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function zonedToInstant(key: string, hour: number, minute: number): Date {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - OFFSET);
}

const two = (n: number) => String(n).padStart(2, "0");

/** "14:30" */
export function formatTime(value: string | number): string {
  const d = new Date(new Date(value).getTime() + OFFSET);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** "05.01, 14:30" */
export function formatDateTime(value: string | number): string {
  const d = new Date(new Date(value).getTime() + OFFSET);
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}, ${formatTime(value)}`;
}
