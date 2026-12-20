import type { AttendanceStatus } from "@/server/db/schema";

export const ATTENDANCE_STATUSES = ["present", "late", "excused", "absent"] as const satisfies readonly AttendanceStatus[];

export interface AttendanceTally {
  /** Lessons the student was in the room for (present and late). */
  present: number;
  late: number;
  excused: number;
  absent: number;
  /** Lessons that count: everything marked except excused ones. */
  marked: number;
  /** Share of the counted lessons, 0-100. Late is half a lesson (Moodle's way); excused is left out. */
  rate: number;
}

/**
 * One student's register on one course. An excused lesson is neither a plus nor a minus: a child with a fever must
 * not look like a truant, and a mentor must not be tempted to mark "present" to protect them.
 */
export function tally(statuses: readonly AttendanceStatus[]): AttendanceTally {
  const n = (s: AttendanceStatus) => statuses.filter((x) => x === s).length;
  const onTime = n("present");
  const late = n("late");
  const absent = n("absent");
  const marked = onTime + late + absent;
  return { present: onTime + late, late, excused: n("excused"), absent, marked, rate: marked ? Math.round(((onTime + late * 0.5) / marked) * 100) : 0 };
}
