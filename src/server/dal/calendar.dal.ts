import "server-only";
import { addDays, dayKey, todayKey } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { getStore, newId } from "@/server/db";
import { parseMeetingUrl } from "@/lib/meeting-url";
import { submissionState, type TestStatus } from "@/server/db/schema";
import { patch } from "@/server/db/types";
import { BroadcastError, ForbiddenError, NotFoundError } from "@/server/errors";
import { instructorScope } from "./_scope";
import { notifyUsers } from "@/server/notify";
import { ASSIGNMENT_REMINDER_HOURS, SESSION_REMINDER_MIN } from "@/server/reminders";
import { attendanceCounts } from "./attendance.dal";
import { checkBadges, myChecks } from "./checks.dal";

/** The after-class check of a lesson as the calendar shows it: staff see how the class did, a student sees their own state. */
export type CalendarCheck =
  | { kind: "class"; testId: string; status: TestStatus; finished: number; enrolled: number; average: number | null }
  | { kind: "mine"; testId: string; status: TestStatus; state: "open" | "inProgress" | "finished" | "stopped"; percent: number | null };

export interface CalendarEventDto {
  id: string;
  kind: "session" | "assignment" | "lesson";
  title: string;
  courseId: string;
  courseTitle: string;
  /** ISO instant (start for sessions, deadline for assignments, finish for lessons) */
  at: string;
  durationMin?: number;
  submitted?: boolean;
  status?: string;
  /** Sessions only: the lesson's check, if it has one. */
  check?: CalendarCheck;
}

/** id → title for a set of courses (one `$in` query). */
async function titlesFor(ids: Iterable<string>): Promise<Map<string, string>> {
  const list = [...new Set(ids)];
  if (!list.length) return new Map();
  const { courses } = await getStore();
  return new Map((await courses.find({ id: { $in: list } }, { fields: ["id", "title"] })).map((c) => [c.id, c.title]));
}

/** Course ids visible to the current user in their calendar. */
async function visibleCourseIds() {
  const user = await assertPermission("calendar:view");
  const { enrollments, courses } = await getStore();
  if (user.role === "student") {
    return { user, ids: (await enrollments.find({ studentId: user.id }, { fields: ["courseId"] })).map((e) => e.courseId) };
  }
  const scope = await instructorScope(user);
  return { user, ids: (await courses.find(scope, { fields: ["id"] })).map((c) => c.id) };
}

export async function getCalendarEvents(fromKey: string, toKey: string): Promise<CalendarEventDto[]> {
  const { user, ids } = await visibleCourseIds();
  const inRange = (iso: string) => {
    const k = dayKey(new Date(iso));
    return k >= fromKey && k <= toKey;
  };
  const { sessions, assignments, submissions, lessonLog } = await getStore();
  const [sess, assigns, log] = await Promise.all([
    ids.length ? sessions.find({ courseId: { $in: ids } }) : [],
    ids.length ? assignments.find({ courseId: { $in: ids } }) : [],
    user.role === "student" ? lessonLog.find({ studentId: user.id }) : [],
  ]);
  const visibleAssigns = assigns.filter((a) => inRange(a.dueAt));
  // "Handed in" means waiting for the teacher or already graded; a piece sent back for a redo is still the student's to do.
  const submitted =
    user.role === "student" && visibleAssigns.length
      ? new Set(
          (await submissions.find({ studentId: user.id, assignmentId: { $in: visibleAssigns.map((a) => a.id) } }, { fields: ["assignmentId", "state", "score"] }))
            .filter((s) => submissionState(s) !== "returned")
            .map((s) => s.assignmentId),
        )
      : new Set<string>();
  const titles = await titlesFor(ids);
  const title = (id: string) => titles.get(id) ?? "";

  const events: CalendarEventDto[] = [];
  const shown = sess.filter((s) => s.status !== "cancelled" && inRange(s.startsAt));
  // The check of each lesson in view: two or three queries however many lessons there are.
  const [classChecks, ownChecks] = await Promise.all([user.role === "student" ? undefined : checkBadges(shown), user.role === "student" ? myChecks(shown.map((s) => s.id), user.id) : undefined]);
  for (const s of shown) {
    const staff = classChecks?.get(s.id);
    const own = ownChecks?.get(s.id);
    const check: CalendarCheck | undefined = staff
      ? { kind: "class", testId: staff.testId, status: staff.status, finished: staff.finished, enrolled: staff.enrolled, average: staff.average }
      : own
        ? { kind: "mine", testId: own.testId, status: own.status, state: own.state, percent: own.percent }
        : undefined;
    events.push({ id: s.id, kind: "session", title: s.title, courseId: s.courseId, courseTitle: title(s.courseId), at: s.startsAt, durationMin: s.durationMin, status: s.status, ...(check ? { check } : {}) });
  }
  for (const a of visibleAssigns) {
    events.push({
      id: a.id,
      kind: "assignment",
      title: a.title,
      courseId: a.courseId,
      courseTitle: title(a.courseId),
      at: a.dueAt,
      submitted: user.role === "student" ? submitted.has(a.id) : undefined,
      status: a.status,
    });
  }
  for (const l of log) {
    if (!inRange(l.at)) continue;
    events.push({ id: l.id, kind: "lesson", title: l.title, courseId: l.courseId, courseTitle: title(l.courseId), at: l.at, durationMin: l.durationMin });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

export async function getUpcomingEvents(limit = 6): Promise<CalendarEventDto[]> {
  const from = todayKey();
  const events = await getCalendarEvents(from, addDays(from, 60));
  const now = Date.now() - 30 * 60_000;
  return events
    .filter((e) => e.kind !== "lesson" && new Date(e.at).getTime() >= now && !e.submitted && e.status !== "closed")
    .slice(0, limit);
}

export async function getStreak(): Promise<{ days: number; last7: boolean[] }> {
  const user = await assertPermission("calendar:view");
  const { lessonLog, attempts, tests } = await getStore();
  const active = new Set((await lessonLog.find({ studentId: user.id }, { fields: ["at"] })).map((l) => dayKey(new Date(l.at))));
  // A finished after-class check counts as a day too: unlike "I finished the lesson", it shows the lesson was understood.
  const finished = await attempts.find({ studentId: user.id, status: "finished" }, { fields: ["testId", "finishedAt"] });
  if (finished.length) {
    const checks = new Set((await tests.find({ id: { $in: finished.map((a) => a.testId) }, sessionId: { $exists: true } }, { fields: ["id"] })).map((t) => t.id));
    for (const a of finished) if (a.finishedAt && checks.has(a.testId)) active.add(dayKey(new Date(a.finishedAt)));
  }
  const today = todayKey();
  let cursor = active.has(today) ? today : addDays(today, -1);
  let days = 0;
  while (active.has(cursor)) {
    days++;
    cursor = addDays(cursor, -1);
  }
  const last7 = Array.from({ length: 7 }, (_, i) => active.has(addDays(today, i - 6)));
  return { days, last7 };
}

/* -------------------------------------------------------------------------- */
/* Teacher: sessions & assignments                                            */
/* -------------------------------------------------------------------------- */

async function ownCourseIds() {
  const user = await assertPermission("schedule:manage");
  const { courses } = await getStore();
  const scope = await instructorScope(user);
  return new Set((await courses.find(scope, { fields: ["id"] })).map((c) => c.id));
}

export async function listTeacherCourseOptions() {
  const user = await assertPermission("schedule:manage");
  const { courses } = await getStore();
  const scope = await instructorScope(user);
  return (await courses.find({ ...scope, status: { $ne: "archived" } }, { fields: ["id", "title", "format"] })).map((c) => ({ id: c.id, title: c.title, format: c.format }));
}

export async function listTeacherSessions() {
  const ids = await ownCourseIds();
  if (!ids.size) return [];
  const { sessions } = await getStore();
  const rows = await sessions.find({ courseId: { $in: [...ids] } }, { sort: { startsAt: -1 } });
  const titles = await titlesFor(rows.map((s) => s.courseId));
  const starters = [...new Set(rows.flatMap((s) => (s.startedBy ? [s.startedBy] : [])))];
  const { users } = await getStore();
  const names = new Map((starters.length ? await users.find({ id: { $in: starters } }, { fields: ["id", "name"] }) : []).map((u) => [u.id, u.name]));
  const [counts, checks] = await Promise.all([attendanceCounts(rows), checkBadges(rows)]);
  return rows.map((s) => ({ ...s, courseTitle: titles.get(s.courseId) ?? "", startedByName: s.startedBy ? names.get(s.startedBy) : undefined, attendance: counts.get(s.id) ?? { marked: 0, present: 0, total: 0 }, check: checks.get(s.id) }));
}

export async function createSession(input: { courseId: string; title: string; startsAt: string; durationMin: number; meetingUrl?: string }) {
  const ids = await ownCourseIds();
  if (!ids.has(input.courseId)) throw new ForbiddenError();
  const link = input.meetingUrl ? parseMeetingUrl(input.meetingUrl) : null;
  if (input.meetingUrl && !link) throw new BroadcastError("invalidLink");
  const { sessions, courses } = await getStore();
  // No link typed: the course keeps using the one from its latest lesson that had one.
  const url = link?.url ?? (await sessions.find({ courseId: input.courseId }, { sort: { startsAt: -1 } })).find((s) => s.meetingUrl)?.meetingUrl;
  await sessions.insert({
    id: newId("s"),
    courseId: input.courseId,
    title: input.title,
    startsAt: input.startsAt,
    durationMin: input.durationMin,
    room: "In the app",
    status: "scheduled",
    ...(url ? { meetingUrl: url } : {}),
    // Already about to start: the "new class" notice is the reminder, a second one would be noise.
    ...(Date.parse(input.startsAt) - Date.now() <= SESSION_REMINDER_MIN * 60_000 ? { reminderSentAt: new Date().toISOString() } : {}),
  });
  await notifyEnrolled(input.courseId, "session-new", input.title);
  // The mentors of the class get the same news, but their link goes to the broadcast list.
  const course = await courses.findOne({ id: input.courseId }, { fields: ["mentorIds"] });
  if (course?.mentorIds?.length) notifyUsers(course.mentorIds, { kind: "session-new", params: { course: (await titlesFor([input.courseId])).get(input.courseId) ?? "", title: input.title }, url: "/mentor" });
}

/** Adds, changes or (with null) removes the Meet/Zoom address of a session the teacher owns. */
export async function setSessionMeetingUrl(id: string, meetingUrl: string | null) {
  const ids = await ownCourseIds();
  const { sessions } = await getStore();
  const s = await sessions.findOne({ id }, { fields: ["id", "courseId", "status"] });
  if (!s) throw new NotFoundError();
  if (!ids.has(s.courseId)) throw new ForbiddenError();
  if (s.status === "cancelled") throw new ForbiddenError();
  const link = meetingUrl ? parseMeetingUrl(meetingUrl) : null;
  if (meetingUrl && !link) throw new BroadcastError("invalidLink");
  await sessions.update({ id }, patch({ meetingUrl: link?.url }));
}

/** Lets every enrolled student know about something new in the course. */
async function notifyEnrolled(courseId: string, kind: "session-new" | "assignment-new", title: string) {
  const { enrollments } = await getStore();
  const [rows, titles] = await Promise.all([enrollments.find({ courseId }, { fields: ["studentId"] }), titlesFor([courseId])]);
  notifyUsers(rows.map((e) => e.studentId), { kind, params: { course: titles.get(courseId) ?? "", title }, url: "/dashboard/calendar" });
}

export async function cancelSession(id: string) {
  const ids = await ownCourseIds();
  const { sessions, courses, enrollments } = await getStore();
  const s = await sessions.findOne({ id }, { fields: ["id", "courseId", "title", "startsAt", "status"] });
  if (!s) throw new NotFoundError();
  if (!ids.has(s.courseId)) throw new ForbiddenError();
  if (s.status === "cancelled") return;
  await sessions.update({ id }, { $set: { status: "cancelled" } });

  // A class that has already happened needs no notice; one that is still ahead tells the students and the mentors.
  if (Date.parse(s.startsAt) <= Date.now()) return;
  const [enrolled, course, titles] = await Promise.all([
    enrollments.find({ courseId: s.courseId }, { fields: ["studentId"] }),
    courses.findOne({ id: s.courseId }, { fields: ["mentorIds"] }),
    titlesFor([s.courseId]),
  ]);
  const params = { course: titles.get(s.courseId) ?? "", title: s.title };
  notifyUsers(enrolled.map((e) => e.studentId), { kind: "session-cancelled", params, url: "/dashboard/calendar" });
  if (course?.mentorIds?.length) notifyUsers(course.mentorIds, { kind: "session-cancelled", params, url: "/mentor" });
}

export async function listTeacherAssignments() {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  if (!ids.size) return [];
  const { assignments, submissions } = await getStore();
  const rows = await assignments.find({ courseId: { $in: [...ids] } }, { sort: { dueAt: -1 } });
  const [subs, titles] = await Promise.all([
    submissions.find({ assignmentId: { $in: rows.map((a) => a.id) } }, { fields: ["assignmentId", "score", "state"] }),
    titlesFor(rows.map((a) => a.courseId)),
  ]);
  return rows.map((a) => {
    const mine = subs.filter((s) => s.assignmentId === a.id);
    const graded = mine.filter((s) => submissionState(s) === "graded" && s.score !== undefined);
    return {
      ...a,
      courseTitle: titles.get(a.courseId) ?? "",
      submissions: mine.length,
      graded: graded.length,
      /** Handed in and waiting for the teacher. */
      toReview: mine.filter((s) => submissionState(s) === "submitted").length,
      avgScore: graded.length ? graded.reduce((n, s) => n + (s.score ?? 0), 0) / graded.length : 0,
    };
  });
}

export async function createAssignment(input: { courseId: string; title: string; dueAt: string; maxScore: number }) {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  if (!ids.has(input.courseId)) throw new ForbiddenError();
  const { assignments } = await getStore();
  await assignments.insert({
    id: newId("a"),
    courseId: input.courseId,
    title: input.title,
    dueAt: input.dueAt,
    maxScore: input.maxScore,
    status: "open",
    // Due within a day already: the "new assignment" notice is enough, no reminder on top of it.
    ...(Date.parse(input.dueAt) - Date.now() <= ASSIGNMENT_REMINDER_HOURS * 3_600_000 ? { reminderSentAt: new Date().toISOString() } : {}),
  });
  await notifyEnrolled(input.courseId, "assignment-new", input.title);
}

export async function closeAssignment(id: string) {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  const { assignments } = await getStore();
  const a = await assignments.findOne({ id }, { fields: ["id", "courseId"] });
  if (!a) throw new NotFoundError();
  if (!ids.has(a.courseId)) throw new ForbiddenError();
  await assignments.update({ id }, { $set: { status: "closed" } });
}
