import "server-only";
import { randomInt } from "node:crypto";
import { canRetake, isMastered, layoutAttempt, mergeTopics, outcome, scoreAttempt, toQuestions, tooManyOptions, topicBreakdown, withoutMeta, type AttemptSummary, type OpenPoints, type QuestionKind, type RetakeRule, type TestQuestion } from "@/lib/exam/engine";
import { GUARD_REASONS, type GuardReason } from "@/lib/exam/guard";
import { parseImport } from "@/lib/exam/import";
import { LIMITS } from "@/lib/exam/limits";
import { assertPermission, getCurrentUser, type SessionUser } from "@/server/auth";
import { rateLimit } from "@/server/rate-limit";
import { getStore, newId } from "@/server/db";
import type { AnswerVisibility, AttemptRecord, TestRecord, TestStatus } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { canManageInstructor, instructorScope } from "./_scope";
import { myEnrollments } from "./_mine";
import { notifyUsers } from "@/server/notify";
import type { Role } from "@/types";

/**
 * Tests (exams). Everything that decides a result happens here, on the server: the right answers stay in the
 * database, the deadline is the server's clock, the score is counted here, and violations can only be added.
 */

/** A rule of the test was broken; `code` is a key of the dictionary's `tests.errors`. */
export class ExamError extends Error {
  constructor(readonly code: "noQuestions" | "tooMany" | "tooManyOptions" | "locked" | "perAttempt" | "notOpen" | "badCode" | "notStudent" | "paidCourse" | "notPublished" | "rateLimited" | "aiUnavailable" | "aiBad" | "noSession" | "sessionTaken" | "choiceOnly") {
    super(code);
    this.name = "ExamError";
  }
}

/** Slack after the deadline for an answer that was already on its way over a slow connection. */
const GRACE_MS = 15_000;

const LIST_FIELDS = ["id", "courseId", "title", "status", "timeLimitMin", "passingPercent", "retakes", "maxAttempts", "questionsPerAttempt", "questionCount", "createdAt", "sessionId"] as const;
type TestHead = Pick<TestRecord, (typeof LIST_FIELDS)[number]>;

const now = () => new Date().toISOString();
const overdue = (a: Pick<AttemptRecord, "deadlineAt">) => Date.now() > Date.parse(a.deadlineAt) + GRACE_MS;
/** How many questions one student gets. */
const sizeOf = (t: Pick<TestRecord, "questionCount" | "questionsPerAttempt">) => Math.min(t.questionsPerAttempt ?? t.questionCount, t.questionCount);

/** Attempt numbers: attempts saved before retakes existed carry none, and that is the first one. */
const noOf = (a: Pick<AttemptRecord, "no">) => a.no ?? 1;
const byNo = (a: Pick<AttemptRecord, "no">, b: Pick<AttemptRecord, "no">) => noOf(a) - noOf(b);

/** The result of a finished attempt in percent; null while it runs or an open answer waits for the teacher. */
const percentOf = (a: AttemptRecord, passing?: number) => (a.status === "finished" ? outcome(a, passing).percent : null);

/** The best graded result among a student's attempts at one test. */
const bestPercent = (mine: readonly AttemptRecord[], passing?: number) => mine.reduce<number | null>((best, a) => {
  const p = percentOf(a, passing);
  return p === null ? best : Math.max(best ?? 0, p);
}, null);

/** The attempt a screen speaks about: the one that is running, else the latest. `mine` is oldest first. */
const currentOf = (mine: readonly AttemptRecord[]) => mine.find((a) => a.status === "in_progress") ?? mine[mine.length - 1] ?? null;

/** The finished attempt with the best graded result; the later one wins a tie. */
const bestOf = (mine: readonly AttemptRecord[], passing?: number) => mine.filter((a) => a.status === "finished").reduce<AttemptRecord | null>((best, a) => (best === null || (percentOf(a, passing) ?? -1) >= (percentOf(best, passing) ?? -1) ? a : best), null);

const retakeRule = (t: Pick<TestRecord, "retakes" | "passingPercent" | "maxAttempts">): RetakeRule => ({ retakes: t.retakes, passingPercent: t.passingPercent, maxAttempts: t.maxAttempts });
const summaries = (mine: readonly AttemptRecord[], passing?: number): AttemptSummary[] => mine.map((a) => ({ status: a.status, flagged: a.flagged, pending: a.status === "finished" && a.pending, percent: percentOf(a, passing) }));

/** Groups attempts by student (or by test), oldest attempt first. */
function groupBy(list: readonly AttemptRecord[], key: "studentId" | "testId"): Map<string, AttemptRecord[]> {
  const groups = new Map<string, AttemptRecord[]>();
  for (const a of [...list].sort(byNo)) groups.set(a[key], [...(groups.get(a[key]) ?? []), a]);
  return groups;
}

async function courseTitles(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { courses } = await getStore();
  return new Map((await courses.find({ id: { $in: [...new Set(ids)] } }, { fields: ["id", "title"] })).map((c) => [c.id, c.title]));
}

/* -------------------------------------------------------------------------- */
/* Finishing and scoring                                                      */
/* -------------------------------------------------------------------------- */

async function writeScore(id: string): Promise<void> {
  const { attempts, tests } = await getStore();
  const a = await attempts.findOne({ id });
  if (!a) return;
  const test = await tests.findOne({ id: a.testId }, { fields: ["questions"] });
  if (!test) return;
  const s = scoreAttempt(test.questions, a);
  await attempts.update({ id }, { $set: { autoScore: s.autoScore, score: s.score, total: s.total, pending: s.pending, grades: s.grades, scored: true } });
}

/** Closes a running attempt exactly once, then scores it (after the flip no more answers can be written). */
async function finish(a: Pick<AttemptRecord, "id" | "deadlineAt">, flagged = false): Promise<void> {
  const { attempts } = await getStore();
  const finishedAt = new Date(Math.min(Date.now(), Date.parse(a.deadlineAt))).toISOString();
  const won = await attempts.update({ id: a.id, status: "in_progress" }, { $set: { status: "finished", finishedAt, flagged } });
  if (won) await writeScore(a.id);
}

/** An attempt whose time is up (the student closed the page, lost the connection) is finished on the next look. */
export async function settle(list: AttemptRecord[]): Promise<AttemptRecord[]> {
  const stale = list.filter((a) => (a.status === "in_progress" && overdue(a)) || (a.status === "finished" && !a.scored));
  if (!stale.length) return list;
  for (const a of stale) {
    if (a.status === "in_progress") await finish(a);
    else await writeScore(a.id);
  }
  const { attempts } = await getStore();
  const fresh = new Map((await attempts.find({ id: { $in: stale.map((a) => a.id) } })).map((a) => [a.id, a]));
  return list.map((a) => fresh.get(a.id) ?? a);
}

/* -------------------------------------------------------------------------- */
/* Teacher                                                                    */
/* -------------------------------------------------------------------------- */

async function managedCourses(user: SessionUser) {
  const { courses } = await getStore();
  const scope = await instructorScope(user);
  return courses.find({ ...scope, status: { $ne: "archived" } }, { fields: ["id", "title"] });
}

async function assertOwnCourse(user: SessionUser, courseId: string) {
  const { courses } = await getStore();
  const course = await courses.findOne({ id: courseId }, { fields: ["id", "title", "instructorId", "status"] });
  if (!course) throw new NotFoundError();
  if (!(await canManageInstructor(user, course.instructorId))) throw new ForbiddenError();
  return course;
}

export async function ownTest(testId: string) {
  const user = await assertPermission("test:manage");
  const { tests } = await getStore();
  const test = await tests.findOne({ id: testId });
  if (!test) throw new NotFoundError();
  const course = await assertOwnCourse(user, test.courseId);
  return { user, test, course };
}

export async function listTestCourseOptions(): Promise<Array<{ id: string; title: string }>> {
  const user = await assertPermission("test:manage");
  return (await managedCourses(user)).map((c) => ({ id: c.id, title: c.title }));
}

export interface ManagedTestRow {
  id: string;
  title: string;
  courseTitle: string;
  status: TestStatus;
  questions: number;
  taken: number;
  average: number | null;
  toGrade: number;
  /** The short check after a live lesson (made from the lesson's screen), not a course test. */
  check: boolean;
}

export async function listManagedTests(): Promise<ManagedTestRow[]> {
  const user = await assertPermission("test:manage");
  const courses = await managedCourses(user);
  if (!courses.length) return [];
  const { tests, attempts } = await getStore();
  const rows = (await tests.find({ courseId: { $in: courses.map((c) => c.id) } }, { fields: LIST_FIELDS, sort: { createdAt: -1 } })) as TestHead[];
  if (!rows.length) return [];
  const all = await settle(await attempts.find({ testId: { $in: rows.map((t) => t.id) } }));
  const titles = new Map(courses.map((c) => [c.id, c.title]));
  return rows.map((t) => {
    const done = all.filter((a) => a.testId === t.id && a.status === "finished");
    // One number per student, the best of their attempts: a retake must not count a student twice.
    const best = new Map<string, number>();
    for (const a of done) if (!a.pending && a.total > 0) best.set(a.studentId, Math.max(best.get(a.studentId) ?? 0, (a.score / a.total) * 100));
    return {
      id: t.id,
      title: t.title,
      courseTitle: titles.get(t.courseId) ?? "",
      status: t.status,
      questions: sizeOf(t),
      taken: new Set(done.map((a) => a.studentId)).size,
      average: best.size ? Math.round([...best.values()].reduce((n, v) => n + v, 0) / best.size) : null,
      toGrade: done.filter((a) => a.pending).length,
      check: !!t.sessionId,
    };
  });
}

export interface TestInput {
  courseId: string;
  title: string;
  timeLimitMin: number;
  passingPercent?: number;
  /** Let a student below the pass mark try again. Needs a pass mark; without one it is switched off. */
  retakes?: boolean;
  /** Attempts in all, the first included; empty = until the pass mark is reached. */
  maxAttempts?: number;
  questionsPerAttempt?: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showAnswers: AnswerVisibility;
  proctored: boolean;
  maxViolations: number;
  source: string;
  /** Makes the test the after-class check of this live lesson (new tests only; see `saveSessionCheck`). */
  sessionId?: string;
}

export async function saveTest(testId: string | null, input: TestInput): Promise<string> {
  const user = await assertPermission("test:manage");
  const existing = testId ? (await ownTest(testId)).test : null;
  await assertOwnCourse(user, input.courseId);

  const questions = toQuestions(parseImport(input.source));
  if (!questions.length) throw new ExamError("noQuestions");
  if (questions.length > LIMITS.questions) throw new ExamError("tooMany");
  if (tooManyOptions(questions)) throw new ExamError("tooManyOptions");
  if (input.questionsPerAttempt && input.questionsPerAttempt > questions.length) throw new ExamError("perAttempt");

  const { tests, attempts, sessions } = await getStore();
  // A check stays the check of its own lesson, in its own course; an ordinary test cannot become one later.
  if (existing?.sessionId && (input.courseId !== existing.courseId || (input.sessionId !== undefined && input.sessionId !== existing.sessionId))) throw new ExamError("locked");
  if (existing && !existing.sessionId && input.sessionId) throw new ExamError("locked");
  if (input.sessionId && !existing) {
    const lesson = await sessions.findOne({ id: input.sessionId }, { fields: ["id", "courseId", "status"] });
    if (!lesson || lesson.courseId !== input.courseId || lesson.status === "cancelled") throw new ExamError("noSession");
    if (await tests.count({ sessionId: input.sessionId })) throw new ExamError("sessionTaken");
  }
  // Once somebody has started, their attempt points into these questions: they stay as they are. Topics and
  // explanations may still be added or corrected: no attempt depends on them.
  if (existing && (await attempts.count({ testId: existing.id }))) {
    const same = JSON.stringify(withoutMeta(existing.questions)) === JSON.stringify(withoutMeta(questions));
    if (!same || existing.courseId !== input.courseId || existing.questionsPerAttempt !== input.questionsPerAttempt) throw new ExamError("locked");
  }

  // A retake is measured against the pass mark: without one there is nothing to reach.
  const retakes = !!input.retakes && !!input.passingPercent;
  const maxAttempts = retakes && input.maxAttempts && input.maxAttempts > 1 ? input.maxAttempts : undefined;
  const fields = { ...input, retakes, maxAttempts, questions, questionCount: questions.length, updatedAt: now() };
  if (existing) {
    const $unset: Record<string, true> = {};
    if (maxAttempts === undefined) $unset.maxAttempts = true;
    if (input.passingPercent === undefined) $unset.passingPercent = true;
    if (input.questionsPerAttempt === undefined) $unset.questionsPerAttempt = true;
    const $set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    await tests.update({ id: existing.id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) });
    return existing.id;
  }
  const id = newId("t");
  try {
    await tests.insert({ ...fields, id, status: "draft", createdAt: now() });
  } catch (err) {
    // Two teachers saving the check of the same lesson at once: the unique key keeps one.
    if (input.sessionId && (err as { code?: number }).code === 11000) throw new ExamError("sessionTaken");
    throw err;
  }
  return id;
}

export async function getTestForEdit(testId: string) {
  const { test } = await ownTest(testId);
  const { attempts } = await getStore();
  return {
    id: test.id,
    locked: (await attempts.count({ testId })) > 0,
    input: {
      courseId: test.courseId,
      title: test.title,
      timeLimitMin: test.timeLimitMin,
      passingPercent: test.passingPercent,
      retakes: test.retakes,
      maxAttempts: test.maxAttempts,
      questionsPerAttempt: test.questionsPerAttempt,
      shuffleQuestions: test.shuffleQuestions,
      shuffleOptions: test.shuffleOptions,
      showAnswers: test.showAnswers,
      proctored: test.proctored,
      maxViolations: test.maxViolations,
      source: test.source,
    } satisfies TestInput,
  };
}

/** Opens or closes a test and, the first time it opens, tells the course's students. The caller has already checked who may do it. */
export async function applyTestStatus(test: Pick<TestRecord, "id" | "courseId" | "title" | "publishedAt">, courseTitle: string, status: "published" | "closed"): Promise<void> {
  const { tests, enrollments } = await getStore();
  const first = status === "published" && !test.publishedAt;
  await tests.update({ id: test.id }, { $set: { status, updatedAt: now(), ...(first ? { publishedAt: now() } : {}) } });
  if (first) {
    const students = await enrollments.find({ courseId: test.courseId }, { fields: ["studentId"] });
    notifyUsers(students.map((e) => e.studentId), { kind: "test-new", params: { course: courseTitle, title: test.title }, url: `/dashboard/tests/${test.id}` });
  }
}

export async function setTestStatus(testId: string, status: "published" | "closed"): Promise<void> {
  const { test, course } = await ownTest(testId);
  await applyTestStatus(test, course.title, status);
}

export async function deleteTest(testId: string): Promise<void> {
  await ownTest(testId);
  const { tests, attempts } = await getStore();
  await attempts.remove({ testId }, { many: true });
  await tests.remove({ id: testId });
}

export interface ResultRow {
  studentId: string;
  name: string;
  /** Admins only. */
  email?: string;
  hue: number;
  attemptId?: string;
  state: "notStarted" | "inProgress" | "finished" | "stopped";
  score?: number;
  total?: number;
  percent: number | null;
  passed: boolean | null;
  pending: boolean;
  seconds?: number;
  violations: number;
  /** Attempts so far; 0 = not started. */
  attempts: number;
  /** The best graded attempt reached the pass mark. */
  mastered: boolean;
}

const secondsOf = (a: AttemptRecord) => (a.finishedAt ? Math.max(0, Math.round((Date.parse(a.finishedAt) - Date.parse(a.startedAt)) / 1000)) : undefined);
const stateOf = (a: AttemptRecord): ResultRow["state"] => (a.status === "in_progress" ? "inProgress" : a.flagged ? "stopped" : "finished");

/**
 * Everyone in the course — also those who have not started, so nobody slips through — the hardest questions and how
 * the group does by topic. A row speaks about one attempt: the one in progress, else the student's best.
 */
export async function getTestResults(testId: string) {
  const { user, test, course } = await ownTest(testId);
  const { attempts, enrollments, users } = await getStore();
  const [list, enrolled] = await Promise.all([attempts.find({ testId }).then(settle), enrollments.find({ courseId: test.courseId }, { fields: ["studentId"] })]);
  const ids = [...new Set([...enrolled.map((e) => e.studentId), ...list.map((a) => a.studentId)])];
  const people = ids.length ? await users.find({ id: { $in: ids } }, { fields: ["id", "name", "email", "hue"] }) : [];
  const byStudent = groupBy(list, "studentId");

  const rows: ResultRow[] = people.map((p) => {
    const mine = byStudent.get(p.id) ?? [];
    const base = { studentId: p.id, name: p.name, ...(user.role === "admin" ? { email: p.email } : {}), hue: p.hue };
    if (!mine.length) return { ...base, state: "notStarted", percent: null, passed: null, pending: false, violations: 0, attempts: 0, mastered: false };
    const a = mine.find((x) => x.status === "in_progress") ?? bestOf(mine, test.passingPercent) ?? mine[mine.length - 1]!;
    const done = a.status === "finished";
    return {
      ...base,
      attemptId: a.id,
      state: stateOf(a),
      ...(done ? { score: a.score, total: a.total, ...outcome(a, test.passingPercent) } : { percent: null, passed: null }),
      pending: done && a.pending,
      seconds: secondsOf(a),
      violations: a.violations.length,
      attempts: mine.length,
      mastered: isMastered(bestPercent(mine, test.passingPercent), test.passingPercent),
    };
  });
  rows.sort((a, b) => Number(!a.attemptId) - Number(!b.attemptId) || (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name));

  // Difficulty is read from every student's first finished attempt: that is what they knew before any retake.
  const first = [...byStudent.values()].flatMap((mine) => mine.find((a) => a.status === "finished") ?? []);
  const hardest = test.questions
    .filter((q) => q.kind === "choice")
    .map((q) => {
      const asked = first.filter((a) => a.items.some((i) => i.q === q.id));
      return { id: q.id, text: q.text, asked: asked.length, correct: asked.length ? Math.round((asked.filter((a) => a.answers[q.id] === q.correct).length / asked.length) * 100) : 0 };
    })
    .filter((q) => q.asked > 0 && q.correct < 100)
    .sort((a, b) => a.correct - b.correct)
    .slice(0, 5);
  const topics = mergeTopics(first.map((a) => topicBreakdown(test.questions, a)));

  return {
    test: { id: test.id, title: test.title, status: test.status, courseId: test.courseId, courseTitle: course.title, questions: sizeOf(test), timeLimitMin: test.timeLimitMin, passingPercent: test.passingPercent, retakes: !!test.retakes, maxAttempts: test.maxAttempts },
    rows,
    hardest,
    topics,
  };
}

export interface ReviewQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  options: string[];
  /** Absent when the viewer may not see the right answers. */
  correct?: number;
  reference?: string;
  /** Why the right answer is right. Absent when the viewer may not see the right answers. */
  explanation?: string;
  topic?: string;
  chosen?: number;
  answer?: string;
  points?: OpenPoints;
  comment?: string;
}

/** The questions of an attempt in the order the student saw them. `reveal` adds the right answers. */
function reviewOf(questions: TestQuestion[], a: AttemptRecord, reveal: boolean): ReviewQuestion[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return a.items.flatMap(({ q: id, o }) => {
    const q = byId.get(id);
    if (!q) return [];
    const chosen = a.answers[id];
    return [{
      id,
      kind: q.kind,
      text: q.text,
      options: o.map((i) => q.options[i]!),
      ...(q.topic ? { topic: q.topic } : {}),
      ...(chosen !== undefined ? { chosen: o.indexOf(chosen) } : {}),
      ...(q.kind === "open" ? { answer: a.texts[id] ?? "", points: a.grades[id]?.points, comment: a.grades[id]?.comment } : {}),
      ...(reveal ? { correct: o.indexOf(q.correct), reference: q.reference, ...(q.explanation ? { explanation: q.explanation } : {}) } : {}),
    }];
  });
}

export async function getAttemptForTeacher(testId: string, attemptId: string) {
  const { user, test } = await ownTest(testId);
  const { attempts, users } = await getStore();
  const found = await attempts.findOne({ id: attemptId, testId });
  if (!found) throw new NotFoundError();
  const [a] = await settle([found]);
  const student = await users.findOne({ id: a!.studentId }, { fields: ["name", "email"] });
  const mine = (await settle(await attempts.find({ testId, studentId: a!.studentId }))).sort(byNo);
  const done = a!.status === "finished";
  return {
    testTitle: test.title,
    student: { name: student?.name ?? "", ...(user.role === "admin" ? { email: student?.email ?? "" } : {}) },
    state: stateOf(a!),
    score: a!.score,
    total: a!.total,
    pending: done && a!.pending,
    ...(done ? outcome(a!, test.passingPercent) : { percent: null, passed: null }),
    seconds: secondsOf(a!),
    startedAt: a!.startedAt,
    violations: a!.violations,
    no: noOf(a!),
    /** All of this student's attempts at the test, oldest first, so the teacher can move between them. */
    siblings: mine.map((x) => ({ id: x.id, no: noOf(x), percent: percentOf(x, test.passingPercent), state: stateOf(x) })),
    topics: done ? topicBreakdown(test.questions, a!) : [],
    questions: reviewOf(test.questions, a!, true),
  };
}

export async function gradeAnswer(testId: string, attemptId: string, questionId: string, points: OpenPoints, comment: string): Promise<void> {
  const { test } = await ownTest(testId);
  const { attempts } = await getStore();
  const a = await attempts.findOne({ id: attemptId, testId, status: "finished" });
  if (!a) throw new NotFoundError();
  const question = test.questions.find((q) => q.id === questionId);
  if (question?.kind !== "open" || !a.items.some((i) => i.q === questionId)) throw new NotFoundError();
  const text = comment.trim().slice(0, LIMITS.comment);
  await attempts.update({ id: attemptId }, { $set: { [`grades.${questionId}`]: { points, ...(text ? { comment: text } : {}) } } });
  await writeScore(attemptId);
}

/** Deletes the attempt so the student can take the test again. */
export async function resetAttempt(testId: string, attemptId: string): Promise<void> {
  await ownTest(testId);
  const { attempts } = await getStore();
  if (!(await attempts.remove({ id: attemptId, testId }))) throw new NotFoundError();
}

/* -------------------------------------------------------------------------- */
/* Mastery: who still has to reach the pass mark                              */
/* -------------------------------------------------------------------------- */

export interface BehindStudent {
  studentId: string;
  name: string;
  hue: number;
  /** Nothing started, a test running now, a graded attempt below the mark, or an answer the teacher has not read yet. */
  state: "notStarted" | "inProgress" | "below" | "waiting";
  attempts: number;
  /** The best graded result so far. */
  best: number | null;
}

export interface MasteryTest {
  id: string;
  title: string;
  passingPercent: number;
  /** Students who reached the pass mark, and everyone on the course. */
  mastered: number;
  total: number;
  behind: BehindStudent[];
}

export interface MasteryCourse {
  id: string;
  title: string;
  tests: MasteryTest[];
}

/**
 * For each course of the signed-in mentor (or teacher, or admin) and each open test with a pass mark: who has not
 * reached it yet. The list a mentor works through with the students in the room after the lesson.
 */
export async function listMastery(): Promise<MasteryCourse[]> {
  const user = await assertPermission("attendance:mark");
  const { courses, tests, enrollments, attempts, users } = await getStore();
  const scope = user.role === "mentor" ? { mentorIds: user.id } : await instructorScope(user);
  const mine = (await courses.find(scope, { fields: ["id", "title", "status"] })).filter((c) => c.status !== "archived");
  if (!mine.length) return [];
  const open = (await tests.find({ courseId: { $in: mine.map((c) => c.id) }, status: "published" }, { fields: LIST_FIELDS, sort: { createdAt: -1 } })) as TestHead[];
  const graded = open.filter((t) => t.passingPercent);
  if (!graded.length) return [];

  const [roster, all] = await Promise.all([
    enrollments.find({ courseId: { $in: mine.map((c) => c.id) } }, { fields: ["courseId", "studentId"] }),
    attempts.find({ testId: { $in: graded.map((t) => t.id) } }).then(settle),
  ]);
  const people = new Map((await users.find({ id: { $in: [...new Set(roster.map((e) => e.studentId))] } }, { fields: ["id", "name", "hue"] })).map((p) => [p.id, p]));
  const byTest = new Map([...groupBy(all, "testId")].map(([id, list]) => [id, groupBy(list, "studentId")]));

  return mine.flatMap((c) => {
    const students = roster.filter((e) => e.courseId === c.id).flatMap((e) => people.get(e.studentId) ?? []);
    const rows = graded.filter((t) => t.courseId === c.id).map((t): MasteryTest => {
      const attemptsOf = byTest.get(t.id) ?? new Map<string, AttemptRecord[]>();
      let mastered = 0;
      const behind: BehindStudent[] = [];
      for (const p of students) {
        const list = attemptsOf.get(p.id) ?? [];
        const best = bestPercent(list, t.passingPercent);
        if (isMastered(best, t.passingPercent)) {
          mastered++;
          continue;
        }
        const last = list[list.length - 1];
        const state: BehindStudent["state"] = !last ? "notStarted" : last.status === "in_progress" ? "inProgress" : last.pending ? "waiting" : "below";
        behind.push({ studentId: p.id, name: p.name, hue: p.hue, state, attempts: list.length, best });
      }
      // Those with a result below the mark come first (they need help), then those who have not tried.
      const rank = { below: 0, waiting: 1, inProgress: 2, notStarted: 3 } as const;
      behind.sort((a, b) => rank[a.state] - rank[b.state] || (a.best ?? 101) - (b.best ?? 101) || a.name.localeCompare(b.name));
      return { id: t.id, title: t.title, passingPercent: t.passingPercent!, mastered, total: students.length, behind };
    });
    return rows.length ? [{ id: c.id, title: c.title, tests: rows }] : [];
  });
}

/* -------------------------------------------------------------------------- */
/* Joining a course by code                                                   */
/* -------------------------------------------------------------------------- */

/** No look-alike characters (I/1, O/0): the code is read out loud in a classroom. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function getJoinCode(courseId: string): Promise<string | null> {
  const user = await assertPermission("course:join-code");
  await assertOwnCourse(user, courseId);
  const { joinCodes } = await getStore();
  return (await joinCodes.findOne({ courseId }))?.id ?? null;
}

/**
 * Creates the course's code, or replaces it (the old one stops working). Only an approved (published) course gets one:
 * a code is a way in, and a way in must not bypass the admin's approval of the course.
 */
export async function renewJoinCode(courseId: string): Promise<string> {
  const user = await assertPermission("course:join-code");
  const course = await assertOwnCourse(user, courseId);
  if (course.status !== "published") throw new ExamError("notPublished");
  const { joinCodes } = await getStore();
  const code = Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  await joinCodes.remove({ courseId }, { many: true });
  await joinCodes.insert({ id: code, courseId });
  return code;
}

type JoinableCourse = { id: string; title: string; studentsCount: number; instructorId: string; resellerId?: string; mentorIds?: string[] };

/**
 * Puts the student on the course. Safe to repeat and safe against two taps at once (the unique index decides);
 * the counter moves only for a new place.
 */
async function addEnrollment(student: { id: string; name: string }, course: JoinableCourse): Promise<void> {
  const { courses, enrollments } = await getStore();
  if (await enrollments.count({ studentId: student.id, courseId: course.id })) return;
  try {
    await enrollments.insert({ id: newId("e"), courseId: course.id, studentId: student.id, lessonsDone: 0, enrolledAt: now() });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return; // the other tap won
    throw error;
  }
  await courses.update({ id: course.id }, { $set: { studentsCount: course.studentsCount + 1 } });

  // Only a new place gets here: the teacher of the class and its mentors learn who joined.
  const params = { name: student.name, course: course.title };
  notifyUsers([course.instructorId, ...(course.resellerId ? [course.resellerId] : [])], { kind: "student-joined", params, url: "/teacher/students" });
  if (course.mentorIds?.length) notifyUsers(course.mentorIds, { kind: "student-joined", params, url: "/mentor" });
}

/** `onlyCourseId`: the code is typed on that course's own page, so a code of another course is refused. */
export async function joinCourse(rawCode: string, onlyCourseId?: string): Promise<{ courseTitle: string }> {
  const user = await assertPermission("test:take");
  if (user.role !== "student") throw new ExamError("notStudent");
  // Guessing codes: a student joins a course or two, never ten in ten minutes.
  if (!(await rateLimit(`join:${user.id}`, 10, 10 * 60)).ok) throw new ExamError("rateLimited");
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { joinCodes, courses } = await getStore();
  const found = code ? await joinCodes.findOne({ id: code }) : null;
  const course = found ? await courses.findOne({ id: found.courseId }, { fields: ["id", "title", "status", "studentsCount", "instructorId", "resellerId", "mentorIds"] }) : null;
  // Only an approved course can be joined, by any road: draft, pending, rejected and archived ones answer "no such code".
  if (!course || course.status !== "published" || (onlyCourseId && course.id !== onlyCourseId)) throw new ExamError("badCode");
  await addEnrollment(user, course);
  return { courseTitle: course.title };
}

/**
 * The "Enroll" button of a course page. There is no online payment yet, so only a free course opens by itself;
 * a paid one opens with the code the teacher hands out once it is paid for.
 */
export async function enrollInCourse(courseId: string): Promise<{ courseTitle: string }> {
  const user = await assertPermission("course:enroll");
  if (user.role !== "student") throw new ExamError("notStudent");
  const { courses } = await getStore();
  const course = await courses.findOne({ id: courseId, status: "published" }, { fields: ["id", "title", "price", "studentsCount", "instructorId", "resellerId", "mentorIds"] });
  if (!course) throw new NotFoundError();
  if (course.price > 0) throw new ExamError("paidCourse");
  await addEnrollment(user, course);
  return { courseTitle: course.title };
}

/** What a course page needs to know about the visitor; nobody signed in is `{ role: null }`. */
export async function getEnrollmentState(courseId: string): Promise<{ role: Role | null; enrolled: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { role: null, enrolled: false };
  if (user.role !== "student") return { role: user.role, enrolled: false };
  const { enrollments } = await getStore();
  return { role: user.role, enrolled: (await enrollments.count({ studentId: user.id, courseId })) > 0 };
}

/* -------------------------------------------------------------------------- */
/* Student                                                                    */
/* -------------------------------------------------------------------------- */

/** Whether the signed-in student is on any course yet. */
export async function hasCourse(): Promise<boolean> {
  const user = await assertPermission("test:take");
  return (await myEnrollments(user.id)).length > 0;
}

export interface MyTestRow {
  id: string;
  title: string;
  courseTitle: string;
  questions: number;
  timeLimitMin: number;
  state: "open" | "inProgress" | "finished" | "stopped";
  /** The best graded result so far (a retake can only improve it). */
  percent: number | null;
  pending: boolean;
  attempts: number;
  /** The pass mark is reached: nothing more to do on this test. */
  mastered: boolean;
  /** Below the pass mark and the test lets the student try again. */
  canRetake: boolean;
  /** The short check after a live lesson. */
  check: boolean;
}

export async function listMyTests(): Promise<MyTestRow[]> {
  const user = await assertPermission("test:take");
  const { tests, attempts } = await getStore();
  const courseIds = (await myEnrollments(user.id)).map((e) => e.courseId);
  if (!courseIds.length) return [];
  const rows = (await tests.find({ courseId: { $in: courseIds }, status: { $ne: "draft" } }, { fields: LIST_FIELDS, sort: { createdAt: -1 } })) as TestHead[];
  const byTest = groupBy(await settle(await attempts.find({ studentId: user.id })), "testId");
  const titles = await courseTitles(rows.map((t) => t.courseId));
  return rows.flatMap((t) => {
    const mine = byTest.get(t.id) ?? [];
    const a = currentOf(mine);
    if (!a && t.status !== "published") return [];
    const done = a?.status === "finished";
    const best = bestPercent(mine, t.passingPercent);
    return [{
      id: t.id,
      title: t.title,
      courseTitle: titles.get(t.courseId) ?? "",
      questions: sizeOf(t),
      timeLimitMin: t.timeLimitMin,
      state: a ? (stateOf(a) as MyTestRow["state"]) : "open",
      percent: done ? best : null,
      pending: !!done && a.pending,
      attempts: mine.length,
      mastered: isMastered(best, t.passingPercent),
      canRetake: t.status === "published" && canRetake(retakeRule(t), summaries(mine, t.passingPercent)),
      check: !!t.sessionId,
    }];
  });
}

/** The test as an enrolled student may know it before and after taking it. */
async function studentTest(testId: string) {
  const user = await assertPermission("test:take");
  if (user.role !== "student") throw new ForbiddenError();
  const { tests, enrollments, attempts } = await getStore();
  const test = await tests.findOne({ id: testId });
  if (!test || test.status === "draft") throw new NotFoundError();
  if (!(await enrollments.count({ studentId: user.id, courseId: test.courseId }))) throw new NotFoundError();
  // Oldest first. A student has several attempts only on a test that allows retakes.
  const mine = (await settle(await attempts.find({ testId, studentId: user.id }))).sort(byNo);
  const attempt = currentOf(mine);
  if (!attempt && test.status !== "published") throw new NotFoundError();
  return { user, test, attempt, mine };
}

export async function getMyTest(testId: string) {
  const { user, test, attempt, mine } = await studentTest(testId);
  const titles = await courseTitles([test.courseId]);
  const retakes = !!test.retakes && !!test.passingPercent;
  const info = {
    id: test.id,
    title: test.title,
    courseTitle: titles.get(test.courseId) ?? "",
    questions: sizeOf(test),
    timeLimitMin: test.timeLimitMin,
    passingPercent: test.passingPercent,
    retakes,
    maxAttempts: retakes ? test.maxAttempts : undefined,
    proctored: test.proctored,
    maxViolations: test.maxViolations,
  };
  const student = { id: user.id, name: user.name };
  if (!attempt) return { info, student, attempt: null };
  if (attempt.status === "in_progress") return { info, student, attempt: { id: attempt.id, state: "inProgress" as const } };

  // "After closing" also waits for the last classmate who is still writing.
  const { attempts } = await getStore();
  const reveal =
    test.showAnswers === "submit" ||
    (test.showAnswers === "closed" && test.status === "closed" && (await settle(await attempts.find({ testId, status: "in_progress" }))).every((a) => a.status === "finished"));
  const best = bestPercent(mine, test.passingPercent);
  return {
    info,
    student,
    attempt: {
      id: attempt.id,
      state: attempt.flagged ? ("stopped" as const) : ("finished" as const),
      score: attempt.score,
      total: attempt.total,
      pending: attempt.pending,
      ...outcome(attempt, test.passingPercent),
      no: noOf(attempt),
      attemptsUsed: mine.length,
      bestPercent: best,
      mastered: isMastered(best, test.passingPercent),
      canRetake: test.status === "published" && canRetake(retakeRule(test), summaries(mine, test.passingPercent)),
      // Which topics went well is no secret: it says nothing about which answers were right.
      topics: topicBreakdown(test.questions, attempt),
      // Without the right to see the answers, the student gets the score only.
      review: reveal ? reviewOf(test.questions, attempt, true) : null,
    },
  };
}

export async function startAttempt(testId: string): Promise<string> {
  const { user, test, attempt, mine } = await studentTest(testId);
  // A running or finished attempt is just looked at again. Another one starts only for a first try, or for a retake
  // the rules of the test allow (below the pass mark, last attempt graded, attempts left).
  const retake = attempt !== null && test.status === "published" && canRetake(retakeRule(test), summaries(mine, test.passingPercent));
  if (attempt && !retake) return attempt.id;
  if (test.status !== "published") throw new ExamError("notOpen");
  const { attempts } = await getStore();
  const items = layoutAttempt(test.questions, { shuffleQuestions: test.shuffleQuestions, shuffleOptions: test.shuffleOptions, perAttempt: test.questionsPerAttempt });
  const id = newId("at");
  const startedAt = Date.now();
  // The highest number, not the count: the teacher may have deleted an earlier attempt.
  const no = mine.reduce((n, a) => Math.max(n, noOf(a)), 0) + 1;
  try {
    await attempts.insert({
      id, testId, courseId: test.courseId, ...(test.sessionId ? { sessionId: test.sessionId } : {}), studentId: user.id, no, status: "in_progress", items,
      answers: {}, texts: {}, violations: [], seen: false,
      startedAt: new Date(startedAt).toISOString(),
      deadlineAt: new Date(startedAt + test.timeLimitMin * 60_000).toISOString(),
      flagged: false, scored: false, total: items.length, autoScore: 0, score: 0, pending: false, grades: {},
    });
  } catch (err) {
    // Two taps on "Start": the unique index keeps one attempt per number.
    const other = await attempts.findOne({ testId, studentId: user.id, no }, { fields: ["id"] });
    if (other) return other.id;
    throw err;
  }
  return id;
}

/* ---------- While the attempt is running (called by /api/tests/attempts) --- */

async function running(attemptId: string) {
  const user = await assertPermission("test:take");
  const { attempts, tests } = await getStore();
  const a = await attempts.findOne({ id: attemptId, studentId: user.id });
  if (!a) throw new NotFoundError();
  if (a.status === "in_progress" && overdue(a)) {
    await finish(a);
    return { a: { ...a, status: "finished" as const }, test: null };
  }
  const test = await tests.findOne({ id: a.testId });
  if (!test) throw new NotFoundError();
  return { a, test };
}

/** What the browser gets: question texts and options in the student's own order. No right answers, no original indices. */
export interface RunningQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  options: string[];
}

export type OpenedAttempt =
  | { finished: true }
  | {
      finished: false;
      /** Time left by the server's clock, so a phone with a wrong clock changes nothing. */
      remainingMs: number;
      questions: RunningQuestion[];
      /** question id → shown position of the picked option. */
      answers: Record<string, number>;
      texts: Record<string, string>;
      proctored: boolean;
      violations: number;
      maxViolations: number;
    };

async function addViolation(a: AttemptRecord, max: number, reason: GuardReason, key?: string): Promise<{ count: number; finished: boolean }> {
  const { attempts } = await getStore();
  // A retried report (the first one arrived, its answer did not) carries the same key and is not added again.
  if (!key || !a.violations.some((v) => v.key === key)) {
    await attempts.update({ id: a.id, status: "in_progress" }, { $push: { violations: { reason, at: now(), ...(key ? { key } : {}) } } });
  }
  const count = (await attempts.findOne({ id: a.id }, { fields: ["violations"] }))?.violations.length ?? 0;
  if (count >= max) await finish(a, true);
  return { count, finished: count >= max };
}

export async function openAttempt(attemptId: string): Promise<OpenedAttempt> {
  const { a, test } = await running(attemptId);
  if (a.status !== "in_progress" || !test) return { finished: true };
  const { attempts } = await getStore();
  let violations = a.violations.length;
  // The questions were already on screen once: the page was closed or reloaded.
  if (test.proctored && a.seen) {
    await attempts.update({ id: a.id }, { $set: { seen: false } });
    const added = await addViolation(a, test.maxViolations, "reopened_exam");
    if (added.finished) return { finished: true };
    violations = added.count;
  }
  const byId = new Map(test.questions.map((q) => [q.id, q]));
  const answers: Record<string, number> = {};
  const questions = a.items.map(({ q: id, o }) => {
    const q = byId.get(id)!;
    if (a.answers[id] !== undefined) answers[id] = o.indexOf(a.answers[id]!);
    return { id, kind: q.kind, text: q.text, options: o.map((i) => q.options[i]!) };
  });
  return { finished: false, remainingMs: Math.max(0, Date.parse(a.deadlineAt) - Date.now()), questions, answers, texts: a.texts, proctored: test.proctored, violations, maxViolations: test.maxViolations };
}

/** The browser confirms the questions arrived: a lost response on a bad connection is not held against anyone. */
export async function markSeen(attemptId: string): Promise<void> {
  const user = await assertPermission("test:take");
  const { attempts } = await getStore();
  await attempts.update({ id: attemptId, studentId: user.id, status: "in_progress" }, { $set: { seen: true } });
}

/** Turns what the browser sent for one question into a database field, or nothing when it does not fit. */
function answerField(a: AttemptRecord, test: TestRecord, questionId: string, value: unknown): [string, number | string] | null {
  const item = a.items.find((i) => i.q === questionId);
  const q = item && test.questions.find((x) => x.id === questionId);
  if (!item || !q) return null;
  if (q.kind === "open") return typeof value === "string" ? [`texts.${questionId}`, value.replace(/\r\n?/g, "\n").slice(0, LIMITS.answer)] : null;
  const original = typeof value === "number" ? item.o[value] : undefined;
  return original === undefined ? null : [`answers.${questionId}`, original];
}

export async function saveAnswers(attemptId: string, values: Record<string, unknown>): Promise<{ finished: boolean }> {
  const { a, test } = await running(attemptId);
  if (a.status !== "in_progress" || !test) return { finished: true };
  const fields = Object.entries(values).flatMap(([id, v]) => {
    const f = answerField(a, test, id, v);
    return f ? [f] : [];
  });
  if (fields.length) {
    const { attempts } = await getStore();
    const matched = await attempts.update({ id: a.id, status: "in_progress" }, { $set: Object.fromEntries(fields) });
    if (!matched) return { finished: true };
  }
  return { finished: false };
}

export async function reportViolation(attemptId: string, reason: string, key?: string): Promise<{ count: number; finished: boolean }> {
  const { a, test } = await running(attemptId);
  if (a.status !== "in_progress" || !test) return { count: a.violations.length, finished: true };
  if (!test.proctored || !(GUARD_REASONS as readonly string[]).includes(reason)) return { count: a.violations.length, finished: false };
  return addViolation(a, test.maxViolations, reason as GuardReason, key);
}

/** The student pressed "Finish" (or the timer ran out): the last answers, then the score. Late answers are ignored. */
export async function submitAttempt(attemptId: string, values: Record<string, unknown>): Promise<{ finished: true }> {
  const saved = await saveAnswers(attemptId, values);
  if (!saved.finished) {
    const { attempts } = await getStore();
    const a = await attempts.findOne({ id: attemptId }, { fields: ["id", "deadlineAt"] });
    if (a) await finish(a);
  }
  return { finished: true };
}
