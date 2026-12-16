import { addDays, dayKey, zonedToInstant } from "@/lib/date";
import { SRS } from "./types";

/** "YYYY-MM-DD" of the study day an instant belongs to. The day starts at `SRS.rolloverHour`, not at midnight. */
export const studyDay = (at: Date | number): string => dayKey(new Date(+at - SRS.rolloverHour * 3_600_000));

/** The instant the day after `at`'s study day begins: every review card due before it is due today. */
export const nextStudyDayStart = (at: Date | number): Date => zonedToInstant(addDays(studyDay(at), 1), SRS.rolloverHour, 0);

/** The last `n` study days, oldest first, ending with the one `at` belongs to. */
export function recentStudyDays(n: number, at: Date | number = Date.now()): string[] {
  const today = studyDay(at);
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}
