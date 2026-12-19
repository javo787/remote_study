/** A lesson the teacher can still open: shown from now until an hour after it should have ended. */
export const NEXT_LESSON_GRACE_MIN = 60;

/**
 * How far back the database is asked to look for lessons that may still count as "next". Nothing lasts longer than this
 * (duration + grace), so older rows never need to be read.
 */
export const NEXT_LESSON_LOOKBACK_MS = 12 * 3600_000;

export interface NextLessonSource {
  id: string;
  courseId: string;
  title: string;
  startsAt: string;
  durationMin: number;
  status: string;
  meetingUrl?: string;
}

/** The first `limit` lessons that are not cancelled and not over for more than the grace period, earliest first. */
export function pickNextLessons<T extends Pick<NextLessonSource, "startsAt" | "durationMin" | "status">>(rows: readonly T[], now = Date.now(), limit = 3): T[] {
  return rows
    .filter((s) => s.status !== "cancelled" && Date.parse(s.startsAt) + (s.durationMin + NEXT_LESSON_GRACE_MIN) * 60_000 >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, limit);
}
