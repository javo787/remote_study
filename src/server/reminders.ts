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
  /** Students nudged for not having studied for a few days. */
  nudged: number;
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

/** A student who has finished no lesson for this many days gets one nudge, and the next one no sooner than this many days later. */
export const IDLE_DAYS = 3;
const NUDGES_PER_RUN = 40;
const DAY_MS = 86_400_000;

/** 08:00-21:00 in Dushanbe (UTC+5): a nudge in the middle of the night only teaches people to mute the phone. */
const isDaytime = (now: number) => {
  const hour = (new Date(now).getUTCHours() + 5) % 24;
  return hour >= 8 && hour < 21;
};

/**
 * "You have not studied for three days": a short, kind push to a student who joined a course at least that long ago and
 * has finished no lesson anywhere since. One nudge per student (not per course), repeated every three days while
 * they stay away, only in the daytime. The mentor sees the same student under "has not started" in My class; this
 * reaches the student before it has to reach the mentor. Safe to run twice: the nudge is claimed before it is sent.
 */
async function nudgeIdleStudents(now: number): Promise<number> {
  // A scan of all open enrolments is the heaviest thing this job does, and a nudge repeats only every few days:
  // the first ten minutes of each hour are enough (the job runs every five minutes).
  if (!isDaytime(now) || new Date(now).getUTCMinutes() >= 10) return 0;
  const { enrollments, lessonLog, courses } = await getStore();
  const cutoff = iso(now - IDLE_DAYS * DAY_MS);
  const open = (await enrollments.find({ enrolledAt: { $lte: cutoff }, completedAt: { $exists: false } }, { fields: ["id", "courseId", "studentId", "lessonsDone", "enrolledAt", "nudgedAt"] })).filter((e) => !e.nudgedAt || e.nudgedAt <= cutoff);
  if (!open.length) return 0;

  const students = [...new Set(open.map((e) => e.studentId))];
  const busy = new Set((await lessonLog.find({ studentId: { $in: students }, at: { $gte: cutoff } }, { fields: ["studentId"] })).map((l) => l.studentId));
  const idle = open.filter((e) => !busy.has(e.studentId));
  if (!idle.length) return 0;

  const docs = await courses.find({ id: { $in: [...new Set(idle.map((e) => e.courseId))] } }, { fields: ["id", "title", "modules"] });
  const byId = new Map(docs.map((c) => [c.id, c]));
  let sent = 0;
  for (const student of new Set(idle.map((e) => e.studentId))) {
    if (sent >= NUDGES_PER_RUN) break;
    const mine = idle.filter((e) => e.studentId === student).sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
    const pick = mine.find((e) => {
      const lessons = byId.get(e.courseId)?.modules.flatMap((m) => m.lessons) ?? [];
      return e.lessonsDone < lessons.length;
    });
    if (!pick) continue;
    const claimed = await enrollments.update({ id: pick.id, nudgedAt: pick.nudgedAt ?? { $exists: false } }, { $set: { nudgedAt: iso(now) } });
    if (!claimed) continue;
    const others = mine.filter((e) => e.id !== pick.id).map((e) => e.id);
    if (others.length) await enrollments.update({ id: { $in: others } }, { $set: { nudgedAt: iso(now) } }, { many: true });
    const course = byId.get(pick.courseId)!;
    notifyUsers([student], { kind: "nudge-idle", params: { course: course.title, title: course.modules.flatMap((m) => m.lessons)[pick.lessonsDone]?.title ?? "" }, url: `/dashboard/courses/${pick.courseId}` });
    sent += 1;
  }
  return sent;
}

/** Run every few minutes by an outside scheduler (see /api/cron/reminders). Safe to run twice: each item is claimed once. */
export async function sendDueReminders(now = Date.now()): Promise<ReminderResult> {
  return { sessions: await remindSessions(now), assignments: await remindAssignments(now), ended: await closeFinishedSessions(now), nudged: await nudgeIdleStudents(now) };
}
