import "server-only";
import { tally, type AttendanceTally } from "@/lib/attendance";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { submissionState } from "@/server/db/schema";

/**
 * "My class": what a hub mentor needs to keep a room of school children honest. The mentor sits with them every day
 * and sees who is absent; this adds what happens between lessons: who has not handed work in, who has not opened a
 * lesson, who is failing tests or was caught leaving the exam page. Students are shown by name only.
 */
export const LOW_ATTENDANCE_PERCENT = 70;
export const LOW_SCORE_PERCENT = 50;
export const NOT_STARTED_DAYS = 7;
/** One missed lesson is bad luck; this many is a pattern. */
export const MIN_LESSONS_FOR_ATTENDANCE_FLAG = 2;

export type ClassFlag = "lowAttendance" | "missingWork" | "lowScores" | "notStarted" | "flaggedTest";

export interface ClassStudentDto {
  id: string;
  name: string;
  hue: number;
  lessonsDone: number;
  lessons: number;
  attendance: { present: number; marked: number; rate: number } | null;
  homework: { due: number; missing: number; toRedo: number; avgPct: number | null };
  tests: { taken: number; avgPct: number | null; flagged: number };
  flags: ClassFlag[];
}

export interface ClassCourseDto {
  id: string;
  title: string;
  hub?: { id: string; name: string };
  students: ClassStudentDto[];
  /** Students with at least one flag. */
  needAttention: number;
}

/**
 * The rules that say a student needs attention, in one place: the mentor's class view and the teacher's student page
 * must never disagree about who is in trouble.
 */
export function studentFlags(i: { attendance: AttendanceTally; missing: number; testAvg: number | null; flaggedTests: number; lessonsDone: number; enrolledAt: string; now: number }): ClassFlag[] {
  const flags: ClassFlag[] = [];
  if (i.attendance.marked >= MIN_LESSONS_FOR_ATTENDANCE_FLAG && i.attendance.rate < LOW_ATTENDANCE_PERCENT) flags.push("lowAttendance");
  if (i.missing > 0) flags.push("missingWork");
  if (i.testAvg !== null && i.testAvg < LOW_SCORE_PERCENT) flags.push("lowScores");
  if (i.flaggedTests > 0) flags.push("flaggedTest");
  if (i.lessonsDone === 0 && i.now - Date.parse(i.enrolledAt) > NOT_STARTED_DAYS * 86_400_000) flags.push("notStarted");
  return flags;
}

const avg = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

export async function getMyClass(now = Date.now()): Promise<ClassCourseDto[]> {
  const user = await assertPermission("class:view");
  if (user.role !== "mentor") return [];
  const { courses, enrollments, users, attendance, assignments, submissions, tests, attempts, hubs } = await getStore();

  const mine = (await courses.find({ mentorIds: user.id })).filter((c) => c.status !== "archived");
  if (!mine.length) return [];
  const courseIds = mine.map((c) => c.id);

  const [enrolled, lines, work, examList, hubList] = await Promise.all([
    enrollments.find({ courseId: { $in: courseIds } }),
    attendance.find({ courseId: { $in: courseIds } }, { fields: ["courseId", "studentId", "status"] }),
    assignments.find({ courseId: { $in: courseIds } }),
    tests.find({ courseId: { $in: courseIds }, status: "published" }, { fields: ["id", "courseId"] }),
    mine.some((c) => c.hubId) ? hubs.find({ id: { $in: mine.flatMap((c) => (c.hubId ? [c.hubId] : [])) } }) : [],
  ]);
  const studentIds = [...new Set(enrolled.map((e) => e.studentId))];
  const [people, subs, tries] = await Promise.all([
    studentIds.length ? users.find({ id: { $in: studentIds } }, { fields: ["id", "name", "hue"] }) : [],
    work.length ? submissions.find({ assignmentId: { $in: work.map((a) => a.id) }, studentId: { $in: studentIds } }) : [],
    examList.length ? attempts.find({ testId: { $in: examList.map((t) => t.id) }, studentId: { $in: studentIds }, status: "finished" }, { fields: ["testId", "studentId", "scored", "total", "score", "flagged"] }) : [],
  ]);
  const person = new Map(people.map((p) => [p.id, p]));
  const hubOf = new Map(hubList.map((h) => [h.id, h]));
  const courseOfTest = new Map(examList.map((t) => [t.id, t.courseId]));

  return mine
    .map((course): ClassCourseDto => {
      const due = work.filter((a) => a.courseId === course.id && Date.parse(a.dueAt) <= now);
      const assignmentIds = new Set(work.filter((a) => a.courseId === course.id).map((a) => a.id));
      const students = enrolled
        .filter((e) => e.courseId === course.id && person.has(e.studentId))
        .map((e): ClassStudentDto => {
          const p = person.get(e.studentId)!;
          const mySubs = subs.filter((s) => s.studentId === p.id && assignmentIds.has(s.assignmentId));
          const handedIn = new Set(mySubs.map((s) => s.assignmentId));
          const graded = mySubs.flatMap((s) => {
            const a = work.find((x) => x.id === s.assignmentId);
            return submissionState(s) === "graded" && s.score !== undefined && a && a.maxScore > 0 ? [(s.score / a.maxScore) * 100] : [];
          });
          const homework = { due: due.length, missing: due.filter((a) => !handedIn.has(a.id)).length, toRedo: mySubs.filter((s) => submissionState(s) === "returned").length, avgPct: avg(graded) };
          const myTries = tries.filter((t) => t.studentId === p.id && courseOfTest.get(t.testId) === course.id);
          // A student may retake a test until the pass mark is reached: each test counts once, by its best graded attempt,
          // so the failed tries on the way to mastery do not read as low scores.
          const bestByTest = new Map<string, number | null>();
          for (const t of myTries) {
            const pct = t.scored && t.total > 0 ? (t.score / t.total) * 100 : null;
            const so_far = bestByTest.get(t.testId);
            bestByTest.set(t.testId, pct === null ? (so_far ?? null) : Math.max(so_far ?? 0, pct));
          }
          const scored = [...bestByTest.values()].flatMap((pct) => (pct === null ? [] : [pct]));
          const examResult = { taken: bestByTest.size, avgPct: avg(scored), flagged: myTries.filter((t) => t.flagged).length };
          const mine = lines.filter((l) => l.courseId === course.id && l.studentId === p.id).map((l) => l.status);
          const reg = tally(mine);
          const flags = studentFlags({ attendance: reg, missing: homework.missing, testAvg: examResult.avgPct, flaggedTests: examResult.flagged, lessonsDone: e.lessonsDone, enrolledAt: e.enrolledAt, now });
          return {
            id: p.id,
            name: p.name,
            hue: p.hue,
            lessonsDone: e.lessonsDone,
            lessons: course.lessonsCount,
            attendance: mine.length ? { present: reg.present, marked: reg.marked, rate: reg.rate } : null,
            homework,
            tests: examResult,
            flags,
          };
        })
        .sort((a, b) => b.flags.length - a.flags.length || a.name.localeCompare(b.name));
      const hub = course.hubId ? hubOf.get(course.hubId) : undefined;
      return { id: course.id, title: course.title, ...(hub ? { hub: { id: hub.id, name: hub.name } } : {}), students, needAttention: students.filter((s) => s.flags.length).length };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
