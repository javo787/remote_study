import type { Locale } from "@/types";

/**
 * All calendar math happens on "YYYY-MM-DD" keys (a calendar date, not an instant) and
 * all display of instants happens in one app time zone. That keeps server-rendered
 * output identical to the client and avoids day-boundary bugs around midnight UTC.
 */
export const APP_TZ = process.env.NEXT_PUBLIC_APP_TZ || "Asia/Dushanbe";

const INTL_LOCALE: Record<Locale, string> = {
  en: "en-US",
  ru: "ru-RU",
  tg: "tg-TJ",
  uz: "uz-UZ",
};

function intlLocale(locale: Locale): string {
  const candidate = INTL_LOCALE[locale];
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([candidate]).length ? candidate : "ru-RU";
  } catch {
    return "en-US";
  }
}

const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface Zoned {
  key: string; // YYYY-MM-DD in APP_TZ
  hour: number;
  minute: number;
}

export function zoned(date: Date): Zoned {
  const p = Object.fromEntries(partsFormatter.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    key: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

export const dayKey = (date: Date) => zoned(date).key;
export const todayKey = () => dayKey(new Date());

/** Calendar key → Date at 12:00 UTC (safe for pure calendar arithmetic). */
export function keyToDate(key: string): Date {
  return new Date(`${key}T12:00:00Z`);
}

export function addDays(key: string, n: number): string {
  const d = keyToDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday-based week start. */
export function startOfWeek(key: string): string {
  const dow = (keyToDate(key).getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(key, -dow);
}

export function weekKeys(anchorKey: string): string[] {
  const start = startOfWeek(anchorKey);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthGridKeys(anchorKey: string): string[] {
  const first = `${anchorKey.slice(0, 7)}-01`;
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function addMonths(key: string, n: number): string {
  const d = keyToDate(`${key.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** A real calendar day: "2027-02-30" has the right shape, but it is not a day (JavaScript would quietly roll it into March). */
export function isValidKey(key: string | undefined | null): key is string {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = keyToDate(key);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

export function formatKey(key: string, locale: Locale, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: "UTC" }).format(keyToDate(key));
}

export function formatDate(
  date: Date | string | number,
  locale: Locale,
  opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: APP_TZ }).format(new Date(date));
}

export function formatTime(date: Date | string | number, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
    timeZone: APP_TZ,
  }).format(new Date(date));
}

export function formatDateTime(date: Date | string | number, locale: Locale): string {
  return `${formatDate(date, locale, { month: "short", day: "numeric", year: "numeric" })}, ${formatTime(date, locale)}`;
}

export function formatHourLabel(hour: number, locale: Locale): string {
  const d = new Date(Date.UTC(2000, 0, 1, hour, 0));
  return new Intl.DateTimeFormat(intlLocale(locale), { hour: "numeric", timeZone: "UTC" }).format(d);
}

export function formatRelative(date: Date | string | number, locale: Locale, now = Date.now()): string {
  const diffSec = Math.round((new Date(date).getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(diffSec, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), "day");
  return rtf.format(Math.round(diffSec / (86400 * 30)), "month");
}

export function formatNumber(n: number, locale: Locale, opts?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(locale), opts).format(n);
}

/** All prices and payments are in Tajik somoni (TJS). The short form people write on a price tag. */
const CURRENCY_LABEL: Record<Locale, string> = { en: "TJS", ru: "смн", tg: "смн", uz: "smn" };

/** "смн" / "smn" / "TJS": the unit to put after a number. */
export const currencyLabel = (locale: Locale): string => CURRENCY_LABEL[locale];

/** "149,99 смн": the amount in somoni, with a non-breaking space so the unit never wraps onto its own line. */
export function formatCurrency(n: number, locale: Locale): string {
  const amount = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: n % 1 === 0 ? 0 : 2, minimumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  return `${amount}\u00A0${currencyLabel(locale)}`;
}

export function compactNumber(n: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export type DayPart = "morning" | "afternoon" | "evening";
export function dayPart(date = new Date()): DayPart {
  const h = zoned(date).hour;
  if (h < 12) return "morning";
  if (h < 18) return "afternoon";
  return "evening";
}

/** Wall-clock time in APP_TZ ("YYYY-MM-DD", hour, minute) → the matching UTC instant. */
export function zonedToInstant(key: string, hour: number, minute: number): Date {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  let guess = wall;
  // Two passes settle the offset even around DST changes.
  for (let i = 0; i < 2; i++) {
    const z = zoned(new Date(guess));
    const [zy, zm, zd] = z.key.split("-").map(Number) as [number, number, number];
    guess -= Date.UTC(zy, zm - 1, zd, z.hour, z.minute) - wall;
  }
  return new Date(guess);
}
