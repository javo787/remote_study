import "server-only";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { makeCode } from "@/lib/guardian-code";
import { notifyUsers } from "@/server/notify";
import { AttendanceError, ForbiddenError, NotFoundError } from "@/server/errors";
import { mayWorkWithCourse, SESSION_OPEN_EARLY_MIN } from "./session-access";

/** A mentor can still correct the register this long after the lesson; the course's teacher and an admin always can. */
export const ATTENDANCE_CORRECTION_HOURS = 24;
/** One class is 10–15 students; this only stops an absurd request. */
const MAX_MARKS = 200;

export type AttendanceStatus = "present" | "absent";

export interface AttendanceCounts {
  /** Students with a line in the register. */
  marked: number;
  present: number;
  /** Students on the course. */
  total: number;
}

type Lock = "tooEarly" | "closed" | "cancelled";

export interface AttendanceSheetDto {
  session: { id: string; title: string; courseId: string; courseTitle: string; startsAt: string; durationMin: number };
  students: Array<{ id: string; name: string; hue: number; status?: AttendanceStatus }>;
  /** null: the register can be changed right now; otherwise why not. */
  locked: Lock | null;
  /** When the register was last changed. */
  markedAt?: string;
}

/** Register counters for a set of lessons: two queries however many lessons there are. */
export async function attendanceCounts(lessons: ReadonlyArray<{ id: string; courseId: string }>): Promise<Map<string, AttendanceCounts>> {
  const out = new Map<string, AttendanceCounts>();
  if (!lessons.length) return out;
  const { attendance, enrollments } = await getStore();
  const [lines, enrolled] = await Promise.all([
    attendance.find({ sessionId: { $in: lessons.map((l) => l.id) } }, { fields: ["sessionId", "status"] }),
    enrollments.find({ courseId: { $in: [...new Set(lessons.map((l) => l.courseId))] } }, { fields: ["courseId"] }),
  ]);
  const size = new Map<string, number>();
  for (const e of enrolled) size.set(e.courseId, (size.get(e.courseId) ?? 0) + 1);
  for (const l of lessons) out.set(l.id, { marked: 0, present: 0, total: size.get(l.courseId) ?? 0 });
  for (const line of lines) {
    const c = out.get(line.sessionId);
    if (!c) continue;
    c.marked += 1;
    if (line.status === "present") c.present += 1;
  }
  return out;
}

/** Why the register of this lesson cannot be changed by this person right now, if it cannot. */
function lockOf(user: { role: string }, s: { status: string; startsAt: string; durationMin: number }): Lock | null {
  if (s.status === "cancelled") return "cancelled";
  if (user.role !== "mentor") return null;
  const now = Date.now();
  const start = Date.parse(s.startsAt);
  if (now < start - SESSION_OPEN_EARLY_MIN * 60_000) return "tooEarly";
  if (now > start + s.durationMin * 60_000 + ATTENDANCE_CORRECTION_HOURS * 3_600_000) return "closed";
  return null;
}

async function loadLesson(sessionId: string) {
  const user = await assertPermission("attendance:mark");
  const { sessions, courses } = await getStore();
  const s = await sessions.findOne({ id: sessionId });
  if (!s) throw new NotFoundError();
  const course = await courses.findOne({ id: s.courseId }, { fields: ["id", "title", "instructorId", "mentorIds"] });
  if (!course) throw new NotFoundError();
  if (!(await mayWorkWithCourse(user, course))) throw new ForbiddenError();
  return { user, s, course };
}

/** The class list of a lesson with what is marked so far. For the mentor, the teacher of the course, and an admin. */
export async function getAttendanceSheet(sessionId: string): Promise<AttendanceSheetDto> {
  const { user, s, course } = await loadLesson(sessionId);
  const { enrollments, users, attendance } = await getStore();
  const [enrolled, lines] = await Promise.all([
    enrollments.find({ courseId: s.courseId }, { fields: ["studentId"] }),
    attendance.find({ sessionId }, { fields: ["studentId", "status", "markedAt"] }),
  ]);
  const people = enrolled.length ? await users.find({ id: { $in: enrolled.map((e) => e.studentId) } }, { fields: ["id", "name", "hue"] }) : [];
  const status = new Map(lines.map((l) => [l.studentId, l.status]));
  return {
    session: { id: s.id, title: s.title, courseId: course.id, courseTitle: course.title, startsAt: s.startsAt, durationMin: s.durationMin },
    students: people.sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, name: p.name, hue: p.hue, status: status.get(p.id) })),
    locked: lockOf(user, s),
    markedAt: lines.map((l) => l.markedAt).sort().at(-1),
  };
}

/**
 * Saves the marks the screen sends: only what changed, in at most three writes however big the class is.
 * Safe to repeat (a retry after a dropped connection changes nothing) and safe when two people save at once.
 */
export async function saveAttendance(sessionId: string, marks: ReadonlyArray<{ studentId: string; status: AttendanceStatus }>): Promise<{ saved: number; markedAt: string }> {
  if (marks.length > MAX_MARKS) throw new AttendanceError("tooMany");
  const { user, s, course } = await loadLesson(sessionId);
  const lock = lockOf(user, s);
  if (lock) throw new AttendanceError(lock);

  const markedAt = new Date().toISOString();
  const wanted = new Map(marks.map((m) => [m.studentId, m.status])); // the last mark for a student wins
  if (!wanted.size) return { saved: 0, markedAt };
  const ids = [...wanted.keys()];

  const { attendance, enrollments } = await getStore();
  const [enrolled, existing] = await Promise.all([
    enrollments.find({ courseId: s.courseId, studentId: { $in: ids } }, { fields: ["studentId"] }),
    attendance.find({ sessionId, studentId: { $in: ids } }, { fields: ["studentId", "status"] }),
  ]);
  if (enrolled.length !== ids.length) throw new AttendanceError("notEnrolled");

  const have = new Map(existing.map((r) => [r.studentId, r.status]));
  const fresh = ids.filter((id) => !have.has(id));
  const changed = ids.filter((id) => have.has(id) && have.get(id) !== wanted.get(id));
  const stamp = { markedBy: user.id, markedAt };

  const rewrite = async (list: string[]) => {
    for (const status of ["present", "absent"] as const) {
      const group = list.filter((id) => wanted.get(id) === status);
      if (group.length) await attendance.update({ sessionId, studentId: { $in: group } }, { $set: { status, ...stamp } }, { many: true });
    }
  };

  if (fresh.length) {
    try {
      await attendance.insert(...fresh.map((studentId) => ({ id: `att_${sessionId}_${studentId}`, sessionId, courseId: s.courseId, studentId, status: wanted.get(studentId)!, ...stamp })));
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      await rewrite(fresh); // somebody marked the same students a moment ago: this save is the later one
    }
  }
  await rewrite(changed);

  // Whoever is newly marked absent hears about it at once, so a wrong mark is corrected while the mentor is still in the room.
  const absent = [...fresh, ...changed].filter((id) => wanted.get(id) === "absent");
  if (absent.length) notifyUsers(absent, { kind: "attendance-absent", params: { course: course.title, title: s.title }, url: `/dashboard/courses/${s.courseId}` });
  return { saved: fresh.length + changed.length, markedAt };
}

/* -------------------------------------------------------------------------- */
/* Student and teacher views                                                   */
/* -------------------------------------------------------------------------- */

export interface StudentAttendanceDto {
  present: number;
  marked: number;
  /** Percent of the marked lessons the student was in the room for. */
  rate: number;
  /** Latest lessons first. */
  recent: Array<{ sessionId: string; title: string; startsAt: string; status: AttendanceStatus }>;
}

/** A student's own register for a course. The caller has checked who is asking and that the student is on the course. */
export async function attendanceOf(studentId: string, courseId: string, limit = 8): Promise<StudentAttendanceDto> {
  const { attendance, sessions } = await getStore();
  const lines = await attendance.find({ courseId, studentId }, { fields: ["sessionId", "status"] });
  const present = lines.filter((l) => l.status === "present").length;
  const lessons = lines.length ? await sessions.find({ id: { $in: lines.map((l) => l.sessionId) } }, { fields: ["id", "title", "startsAt"] }) : [];
  const status = new Map(lines.map((l) => [l.sessionId, l.status]));
  return {
    present,
    marked: lines.length,
    rate: lines.length ? Math.round((present / lines.length) * 100) : 0,
    recent: lessons
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .slice(0, limit)
      .map((l) => ({ sessionId: l.id, title: l.title, startsAt: l.startsAt, status: status.get(l.id)! })),
  };
}

/** Present / marked lessons per student for a course, in one query. The caller has checked the teacher owns the course. */
export async function attendanceByStudent(courseId: string): Promise<Map<string, { present: number; marked: number }>> {
  const { attendance } = await getStore();
  const out = new Map<string, { present: number; marked: number }>();
  for (const l of await attendance.find({ courseId }, { fields: ["studentId", "status"] })) {
    const c = out.get(l.studentId) ?? { present: 0, marked: 0 };
    c.marked += 1;
    if (l.status === "present") c.present += 1;
    out.set(l.studentId, c);
  }
  return out;
}

/** WhatsApp invitation links for the parents of a lesson's students (same access rules as the register). */
export async function parentLinks(sessionId: string) {
  const { s } = await loadLesson(sessionId);
  const secret = process.env.AUTH_SECRET;
  const number = process.env.WHATSAPP_PARENT_NUMBER?.replace(/\D/g, "");
  if (!secret || !number) return null;
  const { enrollments, users } = await getStore();
  const ids = (await enrollments.find({ courseId: s.courseId }, { fields: ["studentId"] })).map((e) => e.studentId);
  return (await users.find({ id: { $in: ids } })).map((u) => ({ id: u.id, name: u.name, linked: u.guardians?.length ?? 0, url: `https://wa.me/${number}?text=${encodeURIComponent(makeCode(u.id, secret))}` }));
}
