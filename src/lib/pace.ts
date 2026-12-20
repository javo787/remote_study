/**
 * Ticking "done" must take about as long as the lesson. Without a floor a student can tap through a whole course in a
 * minute: the certificate, the streak and the teacher's numbers would all say "learned" about nothing. Half the lesson
 * is allowed (people watch at 1.5-2x and skip the intro), and never more than 25 minutes, so a three-hour lecture does
 * not lock the button for ninety. The time counts from when the lesson became the current one: the previous lesson
 * was finished, or the student joined the course.
 */
export const PACE_SHARE = 0.5;
export const PACE_CAP_MIN = 25;

export const minWatchMinutes = (durationMin: number) => Math.min(Math.ceil(Math.max(durationMin, 1) * PACE_SHARE), PACE_CAP_MIN);

/** The moment "done" becomes possible for a lesson that became current at `sinceIso`. */
export const lessonReadyAt = (sinceIso: string, durationMin: number): number => Date.parse(sinceIso) + minWatchMinutes(durationMin) * 60_000;

/** Whole minutes still to wait (0 when the button may be pressed). */
export const waitMinutes = (readyAt: number, now: number): number => Math.max(0, Math.ceil((readyAt - now) / 60_000));
