import "server-only";
import { tally, type AttendanceTally } from "@/lib/attendance";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import type { AttendanceStatus } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { instructorScope } from "./_scope";
import { studentFlags, type ClassFlag } from "./class.dal";
import { workStatus, type WorkStatus } from "./homework.dal";

/**
 * One student, everything a teacher needs to talk to them or to their parents: per course, how far they are, who saw
 * them in the room (with the mentor's notes, which the student never sees), what they handed in and how it was marked,
 * how the tests went. The roster answers "who"; this answers "how is she doing, really". The same attention rules as the
 * mentor's class view decide the flags, so the two screens never disagree.
 */
export const RECENT_LESSONS = 8;

export interface StudentProfileDto {
  student: { id: string; name: string; hue: number; avatar?: string; /** Admins only. */ email?: string };
  courses: Array<{
    id: string;
    title: string;
    hub?: string;
    enrolledAt: string;
    lessonsDone: number;
    lessons: number;
    /** The last time a lesson was finished here. */
    lastLessonAt?: string;
    attendance: AttendanceTally | null;
    recent: Array<{ sessionId: string; title: string; startsAt: string; status: AttendanceStatus; remark?: string }>;
    homework: Array<{ id: string; title: string; dueAt: string; maxScore: number; status: WorkStatus; late: boolean; score?: number }>;
    tests: Array<{ id: string; attemptId: string; title: string; percent: number | null; finishedAt?: string; flagged: boolean; pending: boolean }>;
    flags: ClassFlag[];
  }>;
}

export async function getStudentProfile(studentId: string, now = Date.now()): Promise<StudentProfileDto> {
  const user = await assertPermission("course:view-students");
  const { users, enrollments, courses, attendance, sessions, assignments, submissions, tests, attempts, lessonLog, hubs } = await getStore();

  const mine = await enrollments.find({ studentId });
  // Only courses this teacher (or this senior teacher's team) runs; a student of somebody else's is "not found", not "forbidden".
  const docs = mine.length ? await courses.find({ id: { $in: mine.map((e) => e.courseId) }, ...(await instructorScope(user)) }) : [];
  if (!docs.length) throw new NotFoundError();
  const person = await users.findOne({ id: studentId }, { fields: ["id", "name", "hue", "avatar", "email", "role"] });
  if (!person || person.role !== "student") throw new NotFoundError();

  const ids = docs.map((c) => c.id);
  const [lines, work, exams, log, hubList] = await Promise.all([
    attendance.find({ studentId, courseId: { $in: ids } }, { fields: ["sessionId", "courseId", "status", "remark"] }),
    assignments.find({ courseId: { $in: ids } }),
    tests.find({ courseId: { $in: ids }, status: "published" }, { fields: ["id", "courseId", "title"] }),
    lessonLog.find({ studentId, courseId: { $in: ids } }, { fields: ["courseId", "at"] }),
    docs.some((c) => c.hubId) ? hubs.find({ id: { $in: docs.flatMap((c) => (c.hubId ? [c.hubId] : [])) } }) : [],
  ]);
  const [lessons, subs, tries] = await Promise.all([
    lines.length ? sessions.find({ id: { $in: lines.map((l) => l.sessionId) } }, { fields: ["id", "title", "startsAt"] }) : [],
    work.length ? submissions.find({ studentId, assignmentId: { $in: work.map((a) => a.id) } }) : [],
    exams.length ? attempts.find({ studentId, testId: { $in: exams.map((t) => t.id) }, status: "finished" }) : [],
  ]);
  const lessonOf = new Map(lessons.map((s) => [s.id, s]));
  const hubName = new Map(hubList.map((h) => [h.id, h.name]));

  const rows = docs
    .map((course) => {
      const enrolment = mine.find((e) => e.courseId === course.id)!;
      const marks = lines.filter((l) => l.courseId === course.id);
      const reg = tally(marks.map((l) => l.status));
      const hw = work
        .filter((a) => a.courseId === course.id)
        .map((a) => {
          const s = subs.find((x) => x.assignmentId === a.id);
          const status = workStatus(a, s, now);
          return { id: a.id, title: a.title, dueAt: a.dueAt, maxScore: a.maxScore, status, late: s?.late === true, ...(status === "graded" && s?.score !== undefined ? { score: s.score } : {}) };
        })
        .sort((a, b) => b.dueAt.localeCompare(a.dueAt));
      const exam = tries
        .filter((t) => t.courseId === course.id)
        .map((t) => ({ id: t.testId, attemptId: t.id, title: exams.find((x) => x.id === t.testId)?.title ?? "", percent: t.scored && t.total > 0 ? Math.round((t.score / t.total) * 100) : null, finishedAt: t.finishedAt, flagged: t.flagged || t.violations.length > 0, pending: t.pending }))
        .sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""));
      // Every attempt is listed (the history), but a test counts once in the average: by its best attempt. A student who
      // retook it until the pass mark must not look weak because of the tries on the way.
      const bestByTest = new Map<string, number>();
      for (const t of exam) if (t.percent !== null) bestByTest.set(t.id, Math.max(bestByTest.get(t.id) ?? 0, t.percent));
      const scored = [...bestByTest.values()];
      return {
        id: course.id,
        title: course.title,
        ...(course.hubId && hubName.get(course.hubId) ? { hub: hubName.get(course.hubId)! } : {}),
        enrolledAt: enrolment.enrolledAt,
        lessonsDone: enrolment.lessonsDone,
        lessons: course.lessonsCount,
        lastLessonAt: log.filter((l) => l.courseId === course.id).map((l) => l.at).sort().at(-1),
        attendance: marks.length ? reg : null,
        recent: marks
          .flatMap((l) => {
            const s = lessonOf.get(l.sessionId);
            return s ? [{ sessionId: s.id, title: s.title, startsAt: s.startsAt, status: l.status, ...(l.remark ? { remark: l.remark } : {}) }] : [];
          })
          .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
          .slice(0, RECENT_LESSONS),
        homework: hw,
        tests: exam,
        flags: studentFlags({
          attendance: reg,
          // Past its deadline and never handed in: a debt, closed or not (the same count as the mentor's class view).
          missing: hw.filter((h) => h.status === "missing").length,
          testAvg: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
          flaggedTests: exam.filter((t) => t.flagged).length,
          lessonsDone: enrolment.lessonsDone,
          enrolledAt: enrolment.enrolledAt,
          now,
        }),
      };
    })
    .sort((a, b) => b.flags.length - a.flags.length || a.title.localeCompare(b.title));

  return { student: { id: person.id, name: person.name, hue: person.hue ?? 0, ...(person.avatar ? { avatar: person.avatar } : {}), ...(user.role === "admin" ? { email: person.email } : {}) }, courses: rows };
}
