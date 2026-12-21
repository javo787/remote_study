import "server-only";
import { addDays, dayKey, todayKey, zonedToInstant } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { getStore, newId } from "@/server/db";
import { parseMeetingUrl } from "@/lib/meeting-url";
import { submissionState, type TestStatus } from "@/server/db/schema";
import { patch } from "@/server/db/types";
import { BroadcastError, ForbiddenError, NotFoundError } from "@/server/errors";
import { instructorScope } from "./_scope";
import { notifyUsers } from "@/server/notify";
import { myCourseDocs, myEnrollments, myLessonLog } from "./_mine";
import { ASSIGNMENT_REMINDER_HOURS, SESSION_REMINDER_MIN } from "@/server/reminders";
import { attendanceCounts } from "./attendance.dal";
import { checkBadges, myChecks } from "./checks.dal";
import { workStatus, type WorkStatus } from "./homework.dal";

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
  /** For a session: scheduled | live | ended. For an assignment: open | closed. */
  status?: string;
  /** Students only: where their own work on an assignment stands. */
  work?: WorkStatus;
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
  const { courses } = await getStore();
  if (user.role === "student") return { user, ids: (await myEnrollments(user.id)).map((e) => e.courseId) };
  const scope = await instructorScope(user);
  return { user, ids: (await courses.find(scope, { fields: ["id"] })).map((c) => c.id) };
}

/** How far ahead "Upcoming" looks, and how wide one combined read may get before two separate reads are cheaper. */
export const UPCOMING_DAYS = 60;
const MAX_COMBINED_DAYS = 150;
const DAY_MS = 86_400_000;

/** [start of fromKey, start of the day after toKey) in the app's time zone, as ISO instants the database can compare. */
const instantRange = (fromKey: string, toKey: string) => ({ $gte: zonedToInstant(fromKey, 0, 0).toISOString(), $lt: zonedToInstant(addDays(toKey, 1), 0, 0).toISOString() });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY_MS);

/**
 * Every event in [fromKey, toKey], read with the date range in the query itself. It used to read all the sessions and all
 * the assignments of every course and cut them in memory: a year of classes for a senior teacher's whole team on every
 * click of "next week".
 */
async function loadEvents(user: { id: string; role: string }, ids: string[], titles: Map<string, string>, fromKey: string, toKey: string): Promise<CalendarEventDto[]> {
  const { sessions, assignments, submissions } = await getStore();
  const range = instantRange(fromKey, toKey);
  const [sess, assigns, log] = await Promise.all([
    ids.length ? sessions.find({ courseId: { $in: ids }, startsAt: range }) : [],
    ids.length ? assignments.find({ courseId: { $in: ids }, dueAt: range }) : [],
    user.role === "student" ? myLessonLog(user.id) : [],
  ]);
  const mine =
    user.role === "student" && assigns.length ? new Map((await submissions.find({ studentId: user.id, assignmentId: { $in: assigns.map((a) => a.id) } }, { fields: ["assignmentId", "state", "score"] })).map((s) => [s.assignmentId, s])) : new Map();
  const title = (id: string) => titles.get(id) ?? "";
  const now = Date.now();

  const events: CalendarEventDto[] = [];
  for (const s of sess) {
    if (s.status === "cancelled") continue;
    events.push({ id: s.id, kind: "session", title: s.title, courseId: s.courseId, courseTitle: title(s.courseId), at: s.startsAt, durationMin: s.durationMin, status: s.status });
  }
  for (const a of assigns) {
    const student = user.role === "student";
    const work = student ? workStatus(a, mine.get(a.id), now) : undefined;
    // "Handed in" means waiting for the teacher or already graded; a piece sent back for a redo is still the student's to do.
    events.push({ id: a.id, kind: "assignment", title: a.title, courseId: a.courseId, courseTitle: title(a.courseId), at: a.dueAt, submitted: student ? work === "submitted" || work === "graded" : undefined, status: a.status, ...(work ? { work } : {}) });
  }
  for (const l of log) {
    if (l.at < range.$gte || l.at >= range.$lt || !ids.includes(l.courseId)) continue;
    events.push({ id: l.id, kind: "lesson", title: l.title, courseId: l.courseId, courseTitle: title(l.courseId), at: l.at, durationMin: l.durationMin });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

/** What still needs doing, soonest first: no finished lessons, nothing handed in, no closed assignments, nothing that ended long ago. */
const pickUpcoming = (events: CalendarEventDto[], limit: number, now: number) => events.filter((e) => e.kind !== "lesson" && Date.parse(e.at) >= now - 30 * 60_000 && !e.submitted && e.status !== "closed").slice(0, limit);

/**
 * Puts each lesson's check on the events that are actually shown (the period in view and "Upcoming"): staff see how the
 * class did, a student sees their own state. Two or three queries however many lessons there are, none when none is shown.
 * The events are fresh objects of this request, so they are filled in place.
 */
async function attachChecks(user: { id: string; role: string }, lists: CalendarEventDto[][]): Promise<void> {
  const lessons = new Map<string, { id: string; courseId: string }>();
  for (const list of lists) for (const e of list) if (e.kind === "session") lessons.set(e.id, { id: e.id, courseId: e.courseId });
  if (!lessons.size) return;
  const student = user.role === "student";
  const [staff, own] = await Promise.all([student ? undefined : checkBadges([...lessons.values()]), student ? myChecks([...lessons.keys()], user.id) : undefined]);
  for (const list of lists) {
    for (const e of list) {
      if (e.kind !== "session") continue;
      const c = staff?.get(e.id);
      const m = own?.get(e.id);
      if (c) e.check = { kind: "class", testId: c.testId, status: c.status, finished: c.finished, enrolled: c.enrolled, average: c.average };
      else if (m) e.check = { kind: "mine", testId: m.testId, status: m.status, state: m.state, percent: m.percent };
    }
  }
}

export interface CalendarBundle {
  /** Inside [fromKey, toKey]. */
  events: CalendarEventDto[];
  upcoming: CalendarEventDto[];
  /** Courses the viewer has, for the filter. */
  courses: Array<{ id: string; title: string }>;
}

/**
 * One call for the whole calendar page: the events of the period being looked at, the "Upcoming" list and the courses
 * for the filter. When the period is near today the two are read together in one query instead of two (they used to
 * read the same sessions and assignments twice). `courseId` narrows both to one course; an id the viewer does not have
 * is ignored, not an error.
 */
export async function getCalendarBundle(input: { fromKey: string; toKey: string; courseId?: string; upcomingLimit?: number }): Promise<CalendarBundle> {
  const { user, ids } = await visibleCourseIds();
  const titles = user.role === "student" ? new Map((await myCourseDocs(user.id)).map((c) => [c.id, c.title])) : await titlesFor(ids);
  const courses = ids.map((id) => ({ id, title: titles.get(id) ?? "" })).sort((a, b) => a.title.localeCompare(b.title));
  const shown = input.courseId && ids.includes(input.courseId) ? [input.courseId] : ids;

  const limit = input.upcomingLimit ?? 6;
  const today = todayKey();
  const horizon = addDays(today, UPCOMING_DAYS);
  const lo = input.fromKey < today ? input.fromKey : today;
  const hi = input.toKey > horizon ? input.toKey : horizon;
  const inView = (e: CalendarEventDto) => {
    const k = dayKey(new Date(e.at));
    return k >= input.fromKey && k <= input.toKey;
  };

  const done = async (events: CalendarEventDto[], upcoming: CalendarEventDto[]): Promise<CalendarBundle> => {
    await attachChecks(user, [events, upcoming]);
    return { events, upcoming, courses };
  };

  if (limit === 0) return done(await loadEvents(user, shown, titles, input.fromKey, input.toKey), []);
  if (daysBetween(lo, hi) <= MAX_COMBINED_DAYS) {
    const all = await loadEvents(user, shown, titles, lo, hi);
    return done(all.filter(inView), pickUpcoming(all, limit, Date.now()));
  }
  // Looking far from today (a year back, say): two small reads beat one huge one.
  const [events, ahead] = await Promise.all([loadEvents(user, shown, titles, input.fromKey, input.toKey), loadEvents(user, shown, titles, today, horizon)]);
  return done(events, pickUpcoming(ahead, limit, Date.now()));
}

export async function getStreak(): Promise<{ days: number; last7: boolean[] }> {
  const user = await assertPermission("calendar:view");
  const { attempts } = await getStore();
  const [log, checks] = await Promise.all([
    myLessonLog(user.id),
    // A finished after-class check counts as a day too: unlike "I finished the lesson", it shows the lesson was understood.
    // One narrow query: only attempts on a lesson's check carry `sessionId`.
    attempts.find({ studentId: user.id, status: "finished", sessionId: { $exists: true } }, { fields: ["finishedAt"] }),
  ]);
  const active = new Set(log.map((l) => dayKey(new Date(l.at))));
  for (const a of checks) if (a.finishedAt) active.add(dayKey(new Date(a.finishedAt)));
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
