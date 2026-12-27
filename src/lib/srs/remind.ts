import { zoned } from "@/lib/date";

/**
 * When the daily card reminder may go out. The scheduler calls the reminder job every five minutes round the clock;
 * a push at three in the morning only teaches children to mute the phone, so the job looks at the clock first.
 * Times are wall-clock times in the app time zone (Dushanbe unless NEXT_PUBLIC_APP_TZ says otherwise).
 */

/** The hour the reminders start, unless CARDS_REMIND_HOUR says otherwise: school is over, supper is not yet. */
export const DEFAULT_REMIND_HOUR = 16;
const EARLIEST_HOUR = 7;
const LATEST_HOUR = 20;
/** How long after that hour a reminder may still go out: a run that failed, a long queue, a student who joined late. */
export const REMIND_WINDOW_HOURS = 5;
/** Never later than this, whatever the hour is set to. */
const CURFEW_HOUR = 22;
/** Only the first minutes of an hour are used: the job runs every five minutes and the scan behind it is not free. */
const MINUTES_USED = 10;

/** A student with at least this many days in a row gets the "your streak is at risk" wording instead of the plain one. */
export const STREAK_WORTH_SAVING = 2;

/** The hour from the setting: a whole number from 7 to 20; anything else (empty, text, 3 am) falls back to the default. */
export function remindHour(raw: string | undefined): number {
  const text = raw?.trim() ?? "";
  if (!/^\d{1,2}$/.test(text)) return DEFAULT_REMIND_HOUR;
  const hour = Number(text);
  return hour >= EARLIEST_HOUR && hour <= LATEST_HOUR ? hour : DEFAULT_REMIND_HOUR;
}

/**
 * Whether a run at this moment may send the reminders: the app-zone hour is inside the window that starts at `hour`,
 * and it is one of the first runs of that hour. The minutes are read on the UTC clock, like the other hourly jobs do,
 * so a zone that is off by half an hour still gets its runs.
 */
export function inRemindWindow(now: Date | number, hour: number): boolean {
  const at = new Date(now);
  if (at.getUTCMinutes() >= MINUTES_USED) return false;
  const local = zoned(at).hour;
  return local >= hour && local < Math.min(hour + REMIND_WINDOW_HOURS, CURFEW_HOUR);
}
