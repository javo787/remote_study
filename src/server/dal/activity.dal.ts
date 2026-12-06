import "server-only";
import { dayKey } from "@/lib/date";
import { MAX_GAP_SECONDS, USAGE_RETENTION_DAYS, parsePortalPath } from "@/lib/usage";
import { getStore } from "@/server/db";
import type { ActivityRecord } from "@/server/db/schema";
import type { Role } from "@/types";

export interface Heartbeat {
  /** Random id of this browser tab (16–64 hex chars). */
  sessionId: string;
  /** location.pathname of the page the elapsed time belongs to. */
  path: string;
  device: "mobile" | "desktop";
  /** First beat after the tab (re)appeared: starts the clock without counting the time it was away. */
  fresh?: boolean;
}

export const SESSION_ID = /^[a-f0-9]{16,64}$/;

/**
 * Adds the time since this tab's previous beat to the section it was spent in.
 * The server does the arithmetic: a client can only claim a section, never extra minutes.
 * One row per tab per day, so an overnight tab does not smear its hours over the day it was opened.
 */
export async function recordHeartbeat(user: { id: string; role: Role }, beat: Heartbeat, now = Date.now()): Promise<void> {
  const where = parsePortalPath(beat.path);
  if (!where || !SESSION_ID.test(beat.sessionId)) return;
  const { activity } = await getStore();
  const nowIso = new Date(now).toISOString();
  const day = dayKey(new Date(now));
  const id = `${beat.sessionId}.${day}`;
  const row = (await activity.findOne({ id })) as ActivityRecord | null;

  if (!row) {
    await insertFirst(activity, { id, userId: user.id, role: user.role, day, startedAt: nowIso, lastSeenAt: nowIso, seconds: 0, areas: {}, courses: {}, device: beat.device, locale: where.locale, expireAt: new Date(now + USAGE_RETENTION_DAYS * 86400_000) });
    return;
  }
  if (row.userId !== user.id) return; // somebody else's tab id — never extend another account's row

  const gap = (now - new Date(row.lastSeenAt).getTime()) / 1000;
  const counted = beat.fresh || gap < 0 || gap > MAX_GAP_SECONDS ? 0 : Math.round(gap);
  const areas = { ...row.areas };
  const courses = { ...row.courses };
  if (counted > 0) {
    areas[where.at.area] = (areas[where.at.area] ?? 0) + counted;
    if (where.at.courseId) courses[where.at.courseId] = (courses[where.at.courseId] ?? 0) + counted;
  }
  await activity.update({ id }, { $set: { lastSeenAt: nowIso, seconds: row.seconds + counted, areas, courses, device: beat.device, locale: where.locale } });
}

async function insertFirst(activity: Awaited<ReturnType<typeof getStore>>["activity"], rec: ActivityRecord) {
  try {
    await activity.insert(rec);
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err; // the same tab beat twice at once — the first insert wins
  }
}
