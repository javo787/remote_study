import "server-only";
import { inRemindWindow, remindHour, STREAK_WORTH_SAVING } from "@/lib/srs/remind";
import { remindedToday, studentsWithCardsWaiting } from "@/server/dal/progress.dal";
import { streakOfStudent } from "@/server/dal/study.dal";
import type { NotificationKind } from "@/server/db/schema";
import { notifyUsers } from "@/server/notify";

/**
 * The daily card reminder: once a day, after school, a push to each student who still has cards waiting and has not
 * yet studied enough today to keep the streak. Run by the same scheduler as the class reminders (see
 * /api/cron/reminders, every five minutes); the clock check below turns that into "once a day, after four".
 *
 * - One reminder per student per study day. The teacher's "Remind" button (progress.dal.ts) shares the rule, so a
 *   student the teacher pinged at noon is not pinged again at four, and the other way round.
 * - A student who already made the streak today (ten careful answers, or the queue cleared) is left alone: whatever
 *   is still waiting can wait.
 * - A student with a streak of two days or more gets the "your streak is at risk" wording: that is what makes a
 *   child open the app, more than the number of cards.
 * - A run that is cut short (the cap below, a crash) loses nothing: the next one, five minutes later, finds who has
 *   not been reminded yet and carries on, until the window closes.
 */

/** Students reminded in one run. The next run, five minutes later, carries on, so a big school is not pushed in one burst. */
const PER_RUN = 200;

export interface CardReminderOptions {
  /** The hour the window opens, instead of CARDS_REMIND_HOUR. */
  hour?: number;
  /** Students reminded in this run, at most. */
  perRun?: number;
}

/** Returns how many students were reminded in this run. */
export async function sendCardReminders(now = Date.now(), over: CardReminderOptions = {}): Promise<number> {
  const hour = over.hour ?? remindHour(process.env.CARDS_REMIND_HOUR);
  if (!inRemindWindow(now, hour)) return 0;

  const at = new Date(now);
  const waiting = await studentsWithCardsWaiting(at);
  if (!waiting.size) return 0;
  const reminded = await remindedToday([...waiting.keys()], at);

  // Students with the same wording and the same numbers go out in one call: a class is mostly one message.
  const batches = new Map<string, { kind: NotificationKind; params: Record<string, string>; ids: string[] }>();
  const limit = over.perRun ?? PER_RUN;
  let sent = 0;
  for (const [studentId, count] of waiting) {
    if (sent >= limit) break;
    if (reminded.has(studentId)) continue;
    const streak = await streakOfStudent(studentId, at);
    if (streak.keptToday) continue;

    const atRisk = streak.days >= STREAK_WORTH_SAVING;
    const kind: NotificationKind = atRisk ? "cards-streak" : "cards-remind";
    const params: Record<string, string> = atRisk ? { count: String(count), days: String(streak.days) } : { count: String(count) };
    const id = `${kind}:${count}:${atRisk ? streak.days : 0}`;
    const batch = batches.get(id);
    if (batch) batch.ids.push(studentId);
    else batches.set(id, { kind, params, ids: [studentId] });
    sent += 1;
  }

  for (const { kind, params, ids } of batches.values()) notifyUsers(ids, { kind, params, url: "/dashboard/cards" });
  return sent;
}
