import "server-only";
import { addDays, dayKey, todayKey } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { db, newId } from "@/server/db";
import { ForbiddenError, NotFoundError } from "@/server/errors";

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
}

const courseTitle = (id: string) => db.courses.find((c) => c.id === id)?.title ?? "";

/** Course ids visible to the current user in their calendar. */
async function visibleCourseIds() {
  const user = await assertPermission("calendar:view");
  if (user.role === "student") {
    return { user, ids: new Set(db.enrollments.filter((e) => e.studentId === user.id).map((e) => e.courseId)) };
  }
  const all = user.role === "admin";
  return { user, ids: new Set(db.courses.filter((c) => all || c.instructorId === user.id).map((c) => c.id)) };
}

export async function getCalendarEvents(fromKey: string, toKey: string): Promise<CalendarEventDto[]> {
  const { user, ids } = await visibleCourseIds();
  const inRange = (iso: string) => {
    const k = dayKey(new Date(iso));
    return k >= fromKey && k <= toKey;
  };
  const events: CalendarEventDto[] = [];

  for (const s of db.sessions) {
    if (!ids.has(s.courseId) || s.status === "cancelled" || !inRange(s.startsAt)) continue;
    events.push({ id: s.id, kind: "session", title: s.title, courseId: s.courseId, courseTitle: courseTitle(s.courseId), at: s.startsAt, durationMin: s.durationMin, status: s.status });
  }
  for (const a of db.assignments) {
    if (!ids.has(a.courseId) || !inRange(a.dueAt)) continue;
    events.push({
      id: a.id,
      kind: "assignment",
      title: a.title,
      courseId: a.courseId,
      courseTitle: courseTitle(a.courseId),
      at: a.dueAt,
      submitted: user.role === "student" ? db.submissions.some((s) => s.assignmentId === a.id && s.studentId === user.id) : undefined,
      status: a.status,
    });
  }
  if (user.role === "student") {
    for (const l of db.lessonLog) {
      if (l.studentId !== user.id || !inRange(l.at)) continue;
      events.push({ id: l.id, kind: "lesson", title: l.title, courseId: l.courseId, courseTitle: courseTitle(l.courseId), at: l.at, durationMin: l.durationMin });
    }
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
  const active = new Set(db.lessonLog.filter((l) => l.studentId === user.id).map((l) => dayKey(new Date(l.at))));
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

export async function markSubmitted(assignmentId: string) {
  const user = await assertPermission("calendar:view");
  if (user.role !== "student") throw new ForbiddenError();
  const a = db.assignments.find((x) => x.id === assignmentId);
  if (!a) throw new NotFoundError();
  if (!db.enrollments.some((e) => e.studentId === user.id && e.courseId === a.courseId)) throw new ForbiddenError();
  if (db.submissions.some((s) => s.assignmentId === a.id && s.studentId === user.id)) return;
  db.submissions.push({ id: newId("sub"), assignmentId: a.id, studentId: user.id, submittedAt: new Date().toISOString() });
}

/* -------------------------------------------------------------------------- */
/* Teacher: sessions & assignments                                            */
/* -------------------------------------------------------------------------- */

async function ownCourseIds() {
  const user = await assertPermission("schedule:manage");
  const all = user.role === "admin";
  return new Set(db.courses.filter((c) => all || c.instructorId === user.id).map((c) => c.id));
}

export async function listTeacherCourseOptions() {
  const ids = await ownCourseIds();
  return db.courses.filter((c) => ids.has(c.id) && c.status !== "archived").map((c) => ({ id: c.id, title: c.title, format: c.format }));
}

export async function listTeacherSessions() {
  const ids = await ownCourseIds();
  return db.sessions
    .filter((s) => ids.has(s.courseId))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .map((s) => ({ ...s, courseTitle: courseTitle(s.courseId) }));
}

export async function createSession(input: { courseId: string; title: string; startsAt: string; durationMin: number }) {
  const ids = await ownCourseIds();
  if (!ids.has(input.courseId)) throw new ForbiddenError();
  db.sessions.push({ id: newId("s"), courseId: input.courseId, title: input.title, startsAt: input.startsAt, durationMin: input.durationMin, room: "In the app", status: "scheduled" });
}

export async function cancelSession(id: string) {
  const ids = await ownCourseIds();
  const s = db.sessions.find((x) => x.id === id);
  if (!s) throw new NotFoundError();
  if (!ids.has(s.courseId)) throw new ForbiddenError();
  s.status = "cancelled";
}

export async function listTeacherAssignments() {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  return db.assignments
    .filter((a) => ids.has(a.courseId))
    .sort((a, b) => b.dueAt.localeCompare(a.dueAt))
    .map((a) => {
      const subs = db.submissions.filter((s) => s.assignmentId === a.id);
      return { ...a, courseTitle: courseTitle(a.courseId), submissions: subs.length, graded: subs.filter((s) => s.score !== undefined).length, avgScore: subs.filter((s) => s.score !== undefined).reduce((n, s, _, arr) => n + (s.score ?? 0) / arr.length, 0) };
    });
}

export async function createAssignment(input: { courseId: string; title: string; dueAt: string; maxScore: number }) {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  if (!ids.has(input.courseId)) throw new ForbiddenError();
  db.assignments.push({ id: newId("a"), courseId: input.courseId, title: input.title, dueAt: input.dueAt, maxScore: input.maxScore, status: "open" });
}

export async function closeAssignment(id: string) {
  await assertPermission("assignment:manage");
  const ids = await ownCourseIds();
  const a = db.assignments.find((x) => x.id === id);
  if (!a) throw new NotFoundError();
  if (!ids.has(a.courseId)) throw new ForbiddenError();
  a.status = "closed";
}
