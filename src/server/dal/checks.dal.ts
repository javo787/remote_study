import "server-only";
import { outcome, toQuestions } from "@/lib/exam/engine";
import { parseImport } from "@/lib/exam/import";
import { average, trendOf, type Trend } from "@/lib/progress";
import { can } from "@/lib/rbac";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import type { AttemptRecord, TestStatus } from "@/server/db/schema";
import { CheckError, ForbiddenError, NotFoundError } from "@/server/errors";
import { canManageInstructor } from "./_scope";
import { lockOf, type AttendanceStatus, type Lock } from "./attendance.dal";
import { mayWorkWithCourse } from "./session-access";
import { applyTestStatus, ExamError, saveTest, settle } from "./tests.dal";

/**
 * The check after a live lesson: a short test (a few questions, each scored at once) that belongs to one lesson.
 * The mentor opens it for the room, the students answer on their phones, and everything that comes out of it —
 * who answered, what the class got wrong, how each student moves from lesson to lesson — hangs off the lesson,
 * so the calendar, the lesson's screen and the progress tables all read the same rows.
 *
 * Underneath it is an ordinary test (`tests` / `attempts`, with `sessionId` set): scoring, the deadline and the
 * secrecy of the right answers are the tests DAL's job, nothing is decided twice.
 */

export type CheckState = "notStarted" | "inProgress" | "finished" | "stopped";

/** Seconds are not the point of a check: roughly a minute and a half per question, never less than 5 or more than 30 minutes. */
const minutesFor = (questions: number) => Math.min(30, Math.max(5, Math.ceil(questions * 1.5)));

/** The fields of an attempt that scoring and the screens need; the answers themselves stay in the database. */
const ATTEMPT_FIELDS = ["id", "testId", "studentId", "no", "status", "flagged", "deadlineAt", "scored", "score", "total", "pending", "startedAt", "finishedAt"] as const;

async function attemptsOf(testIds: string[]): Promise<AttemptRecord[]> {
  if (!testIds.length) return [];
  const { attempts } = await getStore();
  return settle((await attempts.find({ testId: { $in: testIds } }, { fields: ATTEMPT_FIELDS })) as AttemptRecord[]);
}

const stateOf = (a: Pick<AttemptRecord, "status" | "flagged"> | undefined): CheckState => (!a ? "notStarted" : a.status === "in_progress" ? "inProgress" : a.flagged ? "stopped" : "finished");

/** A finished attempt as a percent. A check has no open questions, so there is nothing left to wait for. */
const percentOf = (a: AttemptRecord | undefined): number | null => (a && a.status === "finished" ? outcome(a).percent : null);

/**
 * A student has more than one attempt only if retakes were switched on for the check (it is not offered by default).
 * Every screen then reads the best finished attempt of each student, else the one still running: one line per student
 * and test, keyed `testId:studentId`.
 */
function bestOf(list: readonly AttemptRecord[]): Map<string, AttemptRecord> {
  const rank = (a: AttemptRecord) => (a.status === "finished" ? (percentOf(a) ?? 0) + 1 : 0);
  const out = new Map<string, AttemptRecord>();
  for (const a of list) {
    const key = `${a.testId}:${a.studentId}`;
    const held = out.get(key);
    if (!held || rank(a) > rank(held) || (rank(a) === rank(held) && (a.no ?? 1) > (held.no ?? 1))) out.set(key, a);
  }
  return out;
}

/** Was in the room: the register's "present" and "late" (excused and absent were not). */
const wasThere = (status: AttendanceStatus | undefined) => status === "present" || status === "late";

/** Who took it and what the class got: the numbers every screen shows, one line per student. */
function tally(list: AttemptRecord[]) {
  const mine = [...bestOf(list).values()];
  const done = mine.filter((a) => a.status === "finished");
  return { started: mine.length, finished: done.length, average: average(done.flatMap((a) => percentOf(a) ?? [])) };
}

/* -------------------------------------------------------------------------- */
/* One lesson: the mentor's and the teacher's screen                           */
/* -------------------------------------------------------------------------- */

async function loadLesson(sessionId: string) {
  const user = await assertPermission("check:run");
  const { sessions, courses } = await getStore();
  const s = await sessions.findOne({ id: sessionId });
  if (!s) throw new NotFoundError();
  const course = await courses.findOne({ id: s.courseId }, { fields: ["id", "title", "instructorId", "mentorIds"] });
  if (!course) throw new NotFoundError();
  if (!(await mayWorkWithCourse(user, course))) throw new ForbiddenError();
  return { user, s, course };
}

export interface CheckRow {
  studentId: string;
  name: string;
  hue: number;
  /** What the register says about this lesson, if it has been marked. */
  attendance?: AttendanceStatus;
  state: CheckState;
  percent: number | null;
}

export interface SessionCheckDto {
  session: { id: string; title: string; courseId: string; startsAt: string; durationMin: number };
  /** The course's teacher (and a senior teacher or an admin) writes the questions; a mentor only runs the check. */
  canEdit: boolean;
  /** null: this person can open and close the check now; otherwise why not. */
  locked: Lock | null;
  test: null | {
    id: string;
    title: string;
    status: TestStatus;
    questions: number;
    timeLimitMin: number;
    /** Somebody has started: the questions can no longer change. */
    started: boolean;
    /** The questions as typed. Only for those who may edit them: it holds the right answers. */
    source?: string;
  };
  summary: { enrolled: number; started: number; finished: number; average: number | null };
  rows: CheckRow[];
  /** Where the class went wrong, worst first. */
  hardest: Array<{ id: string; text: string; asked: number; correct: number }>;
}

export async function getSessionCheck(sessionId: string): Promise<SessionCheckDto> {
  const { user, s } = await loadLesson(sessionId);
  const { tests, enrollments, users, attendance } = await getStore();
  const [test, enrolled, marks] = await Promise.all([
    tests.findOne({ sessionId }),
    enrollments.find({ courseId: s.courseId }, { fields: ["studentId"] }),
    attendance.find({ sessionId }, { fields: ["studentId", "status"] }),
  ]);
  const canEdit = can(user.role, "test:manage");
  const base = { session: { id: s.id, title: s.title, courseId: s.courseId, startsAt: s.startsAt, durationMin: s.durationMin }, canEdit, locked: lockOf(user, s) };
  if (!test) return { ...base, test: null, summary: { enrolled: enrolled.length, started: 0, finished: 0, average: null }, rows: [], hardest: [] };

  const list = await attemptsOf([test.id]);
  const best = [...bestOf(list).values()];
  const byStudent = new Map(best.map((a) => [a.studentId, a]));
  const ids = [...new Set([...enrolled.map((e) => e.studentId), ...list.map((a) => a.studentId)])];
  const people = ids.length ? await users.find({ id: { $in: ids } }, { fields: ["id", "name", "hue"] }) : [];
  const register = new Map(marks.map((m) => [m.studentId, m.status]));
  const rows: CheckRow[] = people
    .map((p) => {
      const a = byStudent.get(p.id);
      return { studentId: p.id, name: p.name, hue: p.hue, attendance: register.get(p.id), state: stateOf(a), percent: percentOf(a) };
    })
    // Alphabetical, not by result: rows that jump around while the screen refreshes are hard to follow.
    .sort((a, b) => a.name.localeCompare(b.name));

  const full = await attemptsFull(best.filter((a) => a.status === "finished").map((a) => a.id));
  const hardest = test.questions
    .filter((q) => q.kind === "choice")
    .map((q) => {
      const asked = full.filter((a) => a.items.some((i) => i.q === q.id));
      return { id: q.id, text: q.text, asked: asked.length, correct: asked.length ? Math.round((asked.filter((a) => a.answers[q.id] === q.correct).length / asked.length) * 100) : 0 };
    })
    .filter((q) => q.asked > 0 && q.correct < 100)
    .sort((a, b) => a.correct - b.correct)
    .slice(0, 5);

  return {
    ...base,
    test: {
      id: test.id,
      title: test.title,
      status: test.status,
      questions: test.questionCount,
      timeLimitMin: test.timeLimitMin,
      started: list.length > 0,
      ...(canEdit ? { source: test.source } : {}),
    },
    summary: { enrolled: enrolled.length, ...tally(list) },
    rows,
    hardest,
  };
}

/** These attempts with their answers, for the one place that needs them (the hardest questions). */
async function attemptsFull(ids: string[]): Promise<AttemptRecord[]> {
  if (!ids.length) return [];
  const { attempts } = await getStore();
  return attempts.find({ id: { $in: ids } }, { fields: ["id", "items", "answers"] }) as Promise<AttemptRecord[]>;
}

/**
 * The teacher writes (or rewrites) the check of a lesson: only questions with options, because every answer is scored
 * the moment it is given. The settings are fixed on purpose — a few shuffled questions, answers shown right after,
 * no anti-cheat — so a teacher only has to write the questions.
 */
export async function saveSessionCheck(sessionId: string, source: string): Promise<string> {
  await assertPermission("test:manage");
  const { s } = await loadLesson(sessionId);
  if (s.status === "cancelled") throw new CheckError("cancelled");
  const questions = toQuestions(parseImport(source));
  if (questions.some((q) => q.kind !== "choice")) throw new ExamError("choiceOnly");
  const { tests } = await getStore();
  const existing = await tests.findOne({ sessionId }, { fields: ["id"] });
  return saveTest(existing?.id ?? null, {
    courseId: s.courseId,
    title: s.title,
    timeLimitMin: minutesFor(questions.length),
    shuffleQuestions: true,
    shuffleOptions: true,
    showAnswers: "submit",
    proctored: false,
    maxViolations: 3,
    source,
    ...(existing ? {} : { sessionId }),
  });
}

/**
 * Opens the check to the students of the course (they are told, once), or closes it. The mentor can do it in the same
 * window in which he marks the register; the teacher any time. Repeating the same call changes nothing.
 */
export async function setSessionCheckStatus(sessionId: string, status: "published" | "closed"): Promise<void> {
  const { user, s, course } = await loadLesson(sessionId);
  const lock = lockOf(user, s);
  if (lock) throw new CheckError(lock);
  const { tests } = await getStore();
  const test = await tests.findOne({ sessionId }, { fields: ["id", "courseId", "title", "status", "publishedAt"] });
  if (!test) throw new CheckError("noCheck");
  if (test.status === status) return;
  await applyTestStatus(test, course.title, status);
}

/* -------------------------------------------------------------------------- */
/* Many lessons at once: the calendar and the lessons table                    */
/* (no permission check here: the callers have already limited the lessons)    */
/* -------------------------------------------------------------------------- */

export interface CheckBadgeDto {
  testId: string;
  status: TestStatus;
  questions: number;
  finished: number;
  enrolled: number;
  average: number | null;
}

/** For staff: the check of each lesson, with how many of the class finished it and their average. Lessons without a check are left out. */
export async function checkBadges(lessons: ReadonlyArray<{ id: string; courseId: string }>): Promise<Map<string, CheckBadgeDto>> {
  const out = new Map<string, CheckBadgeDto>();
  if (!lessons.length) return out;
  const { tests, enrollments } = await getStore();
  const rows = await tests.find({ sessionId: { $in: lessons.map((l) => l.id) } }, { fields: ["id", "sessionId", "courseId", "status", "questionCount"] });
  if (!rows.length) return out;
  const [list, enrolled] = await Promise.all([attemptsOf(rows.map((t) => t.id)), enrollments.find({ courseId: { $in: [...new Set(rows.map((t) => t.courseId))] } }, { fields: ["courseId"] })]);
  const size = new Map<string, number>();
  for (const e of enrolled) size.set(e.courseId, (size.get(e.courseId) ?? 0) + 1);
  for (const t of rows) {
    const { finished, average: avg } = tally(list.filter((a) => a.testId === t.id));
    out.set(t.sessionId!, { testId: t.id, status: t.status, questions: t.questionCount, finished, enrolled: size.get(t.courseId) ?? 0, average: avg });
  }
  return out;
}

export interface MyCheckDto {
  testId: string;
  status: TestStatus;
  state: "open" | "inProgress" | "finished" | "stopped";
  percent: number | null;
}

/** For a student: the checks of these lessons that they can see (open ones, and any they have taken) and how they did. */
export async function myChecks(lessonIds: readonly string[], studentId: string): Promise<Map<string, MyCheckDto>> {
  const out = new Map<string, MyCheckDto>();
  if (!lessonIds.length) return out;
  const { tests, attempts } = await getStore();
  const rows = await tests.find({ sessionId: { $in: [...lessonIds] }, status: { $ne: "draft" } }, { fields: ["id", "sessionId", "status"] });
  if (!rows.length) return out;
  const mine = await settle((await attempts.find({ studentId, testId: { $in: rows.map((t) => t.id) } }, { fields: ATTEMPT_FIELDS })) as AttemptRecord[]);
  const byTest = new Map([...bestOf(mine).values()].map((a) => [a.testId, a]));
  for (const t of rows) {
    const a = byTest.get(t.id);
    // A closed check nobody started for this student is nothing to show.
    if (!a && t.status !== "published") continue;
    out.set(t.sessionId!, { testId: t.id, status: t.status, state: a ? (stateOf(a) as "inProgress" | "finished" | "stopped") : "open", percent: percentOf(a) });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Progress over time                                                          */
/* -------------------------------------------------------------------------- */

export interface ProgressCell {
  percent: number | null;
  state: CheckState;
  attendance?: AttendanceStatus;
}

export interface CourseProgressDto {
  /** The latest checks that were opened, oldest first: the columns. */
  checks: Array<{ sessionId: string; title: string; startsAt: string; testId: string; present: number; finished: number; enrolled: number; average: number | null }>;
  students: Array<{
    id: string;
    name: string;
    hue: number;
    cells: ProgressCell[];
    taken: number;
    average: number | null;
    trend: Trend | null;
    /** Checks of lessons they were in the room for (present or late) that they did not do. */
    skipped: number;
  }>;
}

/** The class on one page: each student against the last `limit` checks, with an average and where they are heading. */
export async function getCourseCheckProgress(courseId: string, limit = 8): Promise<CourseProgressDto> {
  const user = await assertPermission("course:view-students");
  const { courses, tests, sessions, enrollments, users, attendance } = await getStore();
  const course = await courses.findOne({ id: courseId }, { fields: ["id", "instructorId"] });
  if (!course) throw new NotFoundError();
  if (!(await canManageInstructor(user, course.instructorId))) throw new ForbiddenError();

  const opened = await tests.find({ courseId, sessionId: { $exists: true }, status: { $ne: "draft" } }, { fields: ["id", "sessionId"] });
  if (!opened.length) return { checks: [], students: [] };
  const lessons = new Map((await sessions.find({ id: { $in: opened.map((t) => t.sessionId!) } }, { fields: ["id", "title", "startsAt"] })).map((l) => [l.id, l]));
  const columns = opened
    .flatMap((t) => (lessons.has(t.sessionId!) ? [{ test: t, lesson: lessons.get(t.sessionId!)! }] : []))
    .sort((a, b) => a.lesson.startsAt.localeCompare(b.lesson.startsAt))
    .slice(-limit);

  const [list, enrolled, marks] = await Promise.all([
    attemptsOf(columns.map((c) => c.test.id)),
    enrollments.find({ courseId }, { fields: ["studentId"] }),
    attendance.find({ sessionId: { $in: columns.map((c) => c.lesson.id) } }, { fields: ["sessionId", "studentId", "status"] }),
  ]);
  const attempt = bestOf(list);
  const register = new Map(marks.map((m) => [`${m.sessionId}:${m.studentId}`, m.status]));
  const ids = [...new Set([...enrolled.map((e) => e.studentId), ...list.map((a) => a.studentId)])];
  const people = ids.length ? await users.find({ id: { $in: ids } }, { fields: ["id", "name", "hue"] }) : [];

  const students = people
    .map((p) => {
      const cells: ProgressCell[] = columns.map((c) => {
        const a = attempt.get(`${c.test.id}:${p.id}`);
        return { percent: percentOf(a), state: stateOf(a), attendance: register.get(`${c.lesson.id}:${p.id}`) };
      });
      const percents = cells.flatMap((c) => c.percent ?? []);
      return {
        id: p.id,
        name: p.name,
        hue: p.hue,
        cells,
        taken: percents.length,
        average: average(percents),
        trend: trendOf(percents),
        skipped: cells.filter((c) => wasThere(c.attendance) && c.state === "notStarted").length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    checks: columns.map((c) => {
      const mine = list.filter((a) => a.testId === c.test.id);
      return {
        sessionId: c.lesson.id,
        title: c.lesson.title,
        startsAt: c.lesson.startsAt,
        testId: c.test.id,
        present: marks.filter((m) => m.sessionId === c.lesson.id && wasThere(m.status)).length,
        finished: tally(mine).finished,
        enrolled: enrolled.length,
        average: tally(mine).average,
      };
    }),
    students,
  };
}

export interface MyProgressDto {
  /** The student's latest finished checks, oldest first. */
  items: Array<{ testId: string; title: string; courseTitle: string; at: string; percent: number }>;
  average: number | null;
  trend: Trend | null;
}

/** A student's own line: how the last checks went and where it is heading. */
export async function getMyCheckProgress(limit = 6): Promise<MyProgressDto> {
  const user = await assertPermission("test:take");
  const { attempts, tests, courses } = await getStore();
  const all = (await attempts.find({ studentId: user.id, status: "finished", sessionId: { $exists: true } }, { fields: ATTEMPT_FIELDS })) as AttemptRecord[];
  const mine = [...bestOf(all).values()];
  if (!mine.length) return { items: [], average: null, trend: null };
  const checks = await tests.find({ id: { $in: mine.map((a) => a.testId) } }, { fields: ["id", "title", "courseId"] });
  const byTest = new Map(checks.map((t) => [t.id, t]));
  const titles = new Map((await courses.find({ id: { $in: [...new Set(checks.map((t) => t.courseId))] } }, { fields: ["id", "title"] })).map((c) => [c.id, c.title]));
  const items = mine
    .flatMap((a) => {
      const t = byTest.get(a.testId);
      const percent = percentOf(a);
      return t && percent !== null && a.finishedAt ? [{ testId: t.id, title: t.title, courseTitle: titles.get(t.courseId) ?? "", at: a.finishedAt, percent }] : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const percents = items.map((i) => i.percent);
  return { items: items.slice(-limit), average: average(percents), trend: trendOf(percents) };
}
