import "server-only";
import { getStore } from "@/server/db";
import { notifyUsers } from "@/server/notify";

/** A class reminder goes out this long before the class starts; an assignment reminder this long before the deadline. */
export const SESSION_REMINDER_MIN = 30;
export const ASSIGNMENT_REMINDER_HOURS = 24;
/** If the scheduler was down for a while, a class that began up to this long ago still gets its reminder. */
const LATE_GRACE_MIN = 5;

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * A lesson stays open this long after it should have ended: a mentor can still start it (broadcast window) and a
 * teacher may run over. After that it is over, whether anybody started it or not.
 */
export const SESSION_CLOSE_GRACE_MIN = 60;

export interface ReminderResult {
  sessions: number;
  assignments: number;
  /** Lessons moved to "ended" in this run. */
  ended: number;
}

/**
 * Moves finished lessons to "ended". Before this, a lesson that was started stayed "live" forever and one nobody started
 * stayed "scheduled" forever. Whether it was started stays on the lesson (`startedAt`), so the teacher can still tell a
 * lesson that was taught from one that was missed.
 */
async function closeFinishedSessions(now: number): Promise<number> {
  const { sessions } = await getStore();
  // Lessons are at most a few hours long: only look at the last day and a half so the scan stays small.
  const candidates = await sessions.find({ status: { $in: ["scheduled", "live"] }, startsAt: { $lte: iso(now), $gt: iso(now - 36 * 3_600_000) } }, { fields: ["id", "startsAt", "durationMin"] });
  const over = candidates.filter((s) => Date.parse(s.startsAt) + (s.durationMin + SESSION_CLOSE_GRACE_MIN) * 60_000 <= now).map((s) => s.id);
  if (!over.length) return 0;
  await sessions.update({ id: { $in: over }, status: { $in: ["scheduled", "live"] } }, { $set: { status: "ended" } }, { many: true });
  return over.length;
}

/** Class reminders for students, mentors and the teacher of each class that starts within the next half hour. */
async function remindSessions(now: number): Promise<number> {
  const { sessions, courses, enrollments } = await getStore();
  const due = await sessions.find({
    status: "scheduled",
    reminderSentAt: { $exists: false },
    startsAt: { $gt: iso(now - LATE_GRACE_MIN * 60_000), $lte: iso(now + SESSION_REMINDER_MIN * 60_000) },
  });

  let sent = 0;
  for (const s of due) {
    // Claim the lesson first: if two runs overlap, only the one that wins this update sends.
    if (!(await sessions.update({ id: s.id, reminderSentAt: { $exists: false } }, { $set: { reminderSentAt: iso(now) } }))) continue;
    const [course, enrolled] = await Promise.all([
      courses.findOne({ id: s.courseId }, { fields: ["title", "instructorId", "resellerId", "mentorIds"] }),
      enrollments.find({ courseId: s.courseId }, { fields: ["studentId"] }),
    ]);
    if (!course) continue;
    const params = { course: course.title, title: s.title, min: String(Math.max(1, Math.round((Date.parse(s.startsAt) - now) / 60_000))) };
    const kind = "session-reminder" as const;
    notifyUsers(enrolled.map((e) => e.studentId), { kind, params, url: "/dashboard/calendar" });
    if (course.mentorIds?.length) notifyUsers(course.mentorIds, { kind, params, url: "/mentor" });
    notifyUsers([course.instructorId, ...(course.resellerId ? [course.resellerId] : [])], { kind, params, url: "/teacher/schedule" });
    sent += 1;
  }
  return sent;
}

/** "Due tomorrow" for the students who have not handed the assignment in yet. */
async function remindAssignments(now: number): Promise<number> {
  const { assignments, courses, enrollments, submissions } = await getStore();
  const due = await assignments.find({
    status: "open",
    reminderSentAt: { $exists: false },
    dueAt: { $gt: iso(now), $lte: iso(now + ASSIGNMENT_REMINDER_HOURS * 3_600_000) },
  });

  let sent = 0;
  for (const a of due) {
    if (!(await assignments.update({ id: a.id, reminderSentAt: { $exists: false } }, { $set: { reminderSentAt: iso(now) } }))) continue;
    const [course, enrolled, done] = await Promise.all([
      courses.findOne({ id: a.courseId }, { fields: ["title"] }),
      enrollments.find({ courseId: a.courseId }, { fields: ["studentId"] }),
      submissions.find({ assignmentId: a.id }, { fields: ["studentId"] }),
    ]);
    if (!course) continue;
    const handedIn = new Set(done.map((d) => d.studentId));
    notifyUsers(enrolled.map((e) => e.studentId).filter((id) => !handedIn.has(id)), {
      kind: "assignment-due",
      params: { course: course.title, title: a.title },
      url: "/dashboard/calendar",
    });
    sent += 1;
  }
  return sent;
}

/** Run every few minutes by an outside scheduler (see /api/cron/reminders). Safe to run twice: each item is claimed once. */
export async function sendDueReminders(now = Date.now()): Promise<ReminderResult> {
  return { sessions: await remindSessions(now), assignments: await remindAssignments(now), ended: await closeFinishedSessions(now) };
}
