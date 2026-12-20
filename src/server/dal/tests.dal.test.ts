import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types";

// Who is "signed in" for the next call.
let current: { id: string; role: Role; name: string; email: string; hue: number };

vi.mock("@/server/auth", () => ({
  getCurrentUser: async () => current,
  assertPermission: async (permission: string) => {
    const { can } = await import("@/lib/rbac");
    const { ForbiddenError } = await import("@/server/errors");
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
}));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

import { getStore, type Store } from "@/server/db";
import { getMongoClient } from "@/server/db/connect";
import { openMemoryStore } from "@/server/db/memory";
import { openMongoStore } from "@/server/db/mongo";
import { getStudentToday } from "./today.dal";
import * as dal from "./tests.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const teacher = () => as("teacher", "teacher");
const student = (id = "s1") => as(id, "student");

// The right option is written first, as many teachers do: nothing sent to a student may give that away.
const SOURCE = "?2+2?\n+four\n-five\n-six\n\n?Capital of Tajikistan?\n+Dushanbe\n-Khujand\n\n?Explain homeostasis.\n+Keeping the inner environment stable.";

const input = (over: Partial<dal.TestInput> = {}): dal.TestInput => ({
  courseId: "c1",
  title: "Biology 1",
  timeLimitMin: 10,
  passingPercent: 50,
  shuffleQuestions: false,
  shuffleOptions: true,
  showAnswers: "never",
  proctored: true,
  maxViolations: 3,
  source: SOURCE,
  ...over,
});

async function published(over: Partial<dal.TestInput> = {}) {
  teacher();
  const id = await dal.saveTest(null, input(over));
  await dal.setTestStatus(id, "published");
  return id;
}

async function running(testId: string, who = "s1") {
  student(who);
  const attemptId = await dal.startAttempt(testId);
  const opened = await dal.openAttempt(attemptId);
  if (opened.finished) throw new Error("finished");
  return { attemptId, opened };
}

const position = (opened: Exclude<dal.OpenedAttempt, { finished: true }>, question: number, option: string) => ({
  [opened.questions[question]!.id]: opened.questions[question]!.options.indexOf(option),
});

// `npm run test:mongo` runs the same rules against a real server, in a throwaway database that is removed afterwards.
const MONGO = process.env.TEST_MONGODB_URI;
const SCRATCH = `anvil_test_${Date.now().toString(36)}`;
let mongo: Store | undefined;

async function emptyStore(): Promise<Store> {
  if (!MONGO) return openMemoryStore();
  process.env.MONGODB_DB = SCRATCH;
  mongo ??= await openMongoStore(MONGO);
  await Promise.all(Object.values(mongo).map((col) => col.remove({}, { many: true })));
  return mongo;
}

afterAll(async () => {
  if (!MONGO) return;
  const client = await getMongoClient(MONGO);
  const db = client.db(SCRATCH);
  // Dropping a database needs more rights than some Atlas users have; dropping its collections does not.
  await db.dropDatabase().catch(async () => {
    for (const c of await db.collections()) await c.drop();
  });
  await client.close();
});

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(await emptyStore());
  const store = await getStore();
  const course = { id: "c1", title: "ММТ", instructorId: "teacher", status: "published", studentsCount: 0 };
  await store.courses.insert(course as never);
  for (const [id, role] of [["teacher", "teacher"], ["s1", "student"], ["s2", "student"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
  }
  await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "s1", lessonsDone: 0, enrolledAt: new Date().toISOString() });
});
afterEach(() => vi.useRealTimers());

describe("what a student is sent", () => {
  it("has no right answers, references or original option numbers", async () => {
    const { opened } = await running(await published());
    const sent = JSON.stringify(opened);
    expect(sent).not.toContain("correct");
    expect(sent).not.toContain("reference");
    expect(sent).not.toContain("inner environment");
    expect(Object.keys(opened.questions[0]!).sort()).toEqual(["id", "kind", "options", "text"]);
  });

  it("scores by the option picked, wherever it was shown", async () => {
    const testId = await published();
    const { attemptId, opened } = await running(testId);
    await dal.submitAttempt(attemptId, { ...position(opened, 0, "four"), ...position(opened, 1, "Khujand") });
    const mine = await dal.getMyTest(testId);
    expect(mine.attempt).toMatchObject({ state: "finished", score: 1, total: 3, pending: false, percent: 33, passed: false, review: null });
  });

  it("shows the answers only after closing when set so", async () => {
    const testId = await published({ showAnswers: "closed" });
    const { attemptId } = await running(testId);
    await dal.submitAttempt(attemptId, {});
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ review: null });
    teacher();
    await dal.setTestStatus(testId, "closed");
    student();
    expect((await dal.getMyTest(testId)).attempt).toHaveProperty("review.0.correct");
  });
});

describe("access", () => {
  it("hides drafts and other courses, and keeps students out of teacher functions", async () => {
    teacher();
    const draft = await dal.saveTest(null, input());
    student();
    await expect(dal.getMyTest(draft)).rejects.toThrow("Not found");
    await expect(dal.getTestResults(draft)).rejects.toThrow("access");
    const testId = await published();
    student("s2");
    await expect(dal.startAttempt(testId)).rejects.toThrow("Not found");
    as("other", "teacher");
    await expect(dal.getTestResults(testId)).rejects.toThrow("access");
    await expect(dal.saveTest(null, input())).rejects.toThrow("access");
  });

  it("does not let one student touch another's attempt", async () => {
    const { attemptId } = await running(await published());
    student("s2");
    await expect(dal.openAttempt(attemptId)).rejects.toThrow("Not found");
    await expect(dal.submitAttempt(attemptId, {})).rejects.toThrow("Not found");
  });

  it("lets a student join with the course code", async () => {
    const testId = await published();
    teacher();
    const code = await dal.renewJoinCode("c1");
    student("s2");
    await expect(dal.joinCourse("WRONGONE")).rejects.toThrow("badCode");
    expect(await dal.joinCourse(` ${code.toLowerCase()} `)).toEqual({ courseTitle: "ММТ" });
    await expect(dal.startAttempt(testId)).resolves.toBeTruthy();
  });
});

describe("enrolling from a course page", () => {
  const setPrice = async (price: number) => (await getStore()).courses.update({ id: "c1" }, { $set: { price } });

  it("puts a student on a free course once, however many times it is pressed", async () => {
    await setPrice(0);
    student("s2");
    expect(await dal.getEnrollmentState("c1")).toEqual({ role: "student", enrolled: false });
    await expect(Promise.all([dal.enrollInCourse("c1"), dal.enrollInCourse("c1")])).resolves.toHaveLength(2);
    const store = await getStore();
    expect(await store.enrollments.count({ studentId: "s2", courseId: "c1" })).toBe(1);
    expect(await dal.getEnrollmentState("c1")).toEqual({ role: "student", enrolled: true });
  });

  it("leaves a paid course to the teacher's code", async () => {
    await setPrice(500);
    student("s2");
    await expect(dal.enrollInCourse("c1")).rejects.toThrow("paidCourse");
    teacher();
    const code = await dal.renewJoinCode("c1");
    student("s2");
    expect(await dal.joinCourse(code, "c1")).toEqual({ courseTitle: "ММТ" });
    expect((await dal.getEnrollmentState("c1")).enrolled).toBe(true);
  });

  it("refuses a code that belongs to another course, and unpublished or unknown courses", async () => {
    await setPrice(0);
    const store = await getStore();
    await store.courses.insert({ id: "c2", title: "English", instructorId: "teacher", status: "draft", studentsCount: 0, price: 0 } as never);
    teacher();
    const code = await dal.renewJoinCode("c1");
    student("s2");
    await expect(dal.joinCourse(code, "c2")).rejects.toThrow("badCode");
    await expect(dal.enrollInCourse("c2")).rejects.toThrow("Not found");
    await expect(dal.enrollInCourse("nope")).rejects.toThrow("Not found");
  });

  it("is for students only", async () => {
    await setPrice(0);
    teacher();
    await expect(dal.enrollInCourse("c1")).rejects.toThrow("notStudent");
    expect(await dal.getEnrollmentState("c1")).toEqual({ role: "teacher", enrolled: false });
  });
});

describe("time and violations", () => {
  it("gives one attempt and ignores answers after the deadline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
    const testId = await published();
    const { attemptId, opened } = await running(testId);
    expect(await dal.startAttempt(testId)).toBe(attemptId);
    await dal.saveAnswers(attemptId, position(opened, 0, "four"));
    vi.setSystemTime(new Date("2026-12-11T10:11:00Z"));
    expect(await dal.saveAnswers(attemptId, position(opened, 1, "Dushanbe"))).toEqual({ finished: true });
    await dal.submitAttempt(attemptId, position(opened, 1, "Dushanbe"));
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ score: 1 });
  });

  it("stops the test at the limit, and nothing can be changed afterwards", async () => {
    const testId = await published();
    const { attemptId, opened } = await running(testId);
    expect(await dal.reportViolation(attemptId, "left_exam_area")).toEqual({ count: 1, finished: false });
    expect(await dal.reportViolation(attemptId, "made-up")).toEqual({ count: 1, finished: false });
    await dal.reportViolation(attemptId, "focus_lost");
    expect(await dal.reportViolation(attemptId, "window_resized")).toEqual({ count: 3, finished: true });
    await dal.submitAttempt(attemptId, position(opened, 0, "four"));
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ state: "stopped", score: 0 });
  });

  it("counts a retried report once", async () => {
    const { attemptId } = await running(await published());
    await dal.reportViolation(attemptId, "focus_lost", "k1");
    expect(await dal.reportViolation(attemptId, "focus_lost", "k1")).toEqual({ count: 1, finished: false });
    expect(await dal.reportViolation(attemptId, "focus_lost", "k2")).toEqual({ count: 2, finished: false });
  });

  it("counts a reload once the questions were seen, not a lost response", async () => {
    const { attemptId } = await running(await published());
    expect(await dal.openAttempt(attemptId)).toMatchObject({ violations: 0 });
    await dal.markSeen(attemptId);
    expect(await dal.openAttempt(attemptId)).toMatchObject({ violations: 1 });
  });
});

describe("teacher", () => {
  it("grades open answers and sees who has not started", async () => {
    const testId = await published();
    const store = await getStore();
    await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "s2", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    const { attemptId, opened } = await running(testId);
    await dal.submitAttempt(attemptId, { ...position(opened, 0, "four"), ...position(opened, 1, "Dushanbe"), [opened.questions[2]!.id]: "Stability" });
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ pending: true, percent: null });
    teacher();
    let results = await dal.getTestResults(testId);
    expect(results.rows.map((r) => r.state)).toEqual(["finished", "notStarted"]);
    await dal.gradeAnswer(testId, attemptId, opened.questions[2]!.id, 0.5, "short");
    results = await dal.getTestResults(testId);
    expect(results.rows[0]).toMatchObject({ score: 2.5, percent: 83, passed: true, pending: false });
  });

  it("cannot change the questions once somebody started, but can change the title", async () => {
    const testId = await published();
    await running(testId);
    teacher();
    await expect(dal.saveTest(testId, input({ source: "?New?\n+a\n-b" }))).rejects.toThrow("locked");
    await expect(dal.saveTest(testId, input({ title: "Biology 1a" }))).resolves.toBe(testId);
  });
});

// Two choice questions with a topic and an explanation each; every right answer is the first line.
const TOPICAL = [
  "Topic: Arithmetic",
  "?2+2?",
  "+four",
  "-five",
  "Explanation: Two and two make four.",
  "",
  "Topic: Geography",
  "?Capital of Tajikistan?",
  "+Dushanbe",
  "-Khujand",
  "Explanation: Dushanbe has been the capital since 1929.",
].join("\n");
const RIGHT: Record<string, string> = { "2+2?": "four", "Capital of Tajikistan?": "Dushanbe" };
const WRONG: Record<string, string> = { "2+2?": "five", "Capital of Tajikistan?": "Khujand" };

/** The student starts (or retakes) the test and answers: the first `right` questions rightly, the rest wrongly. */
async function take(testId: string, right: number, who = "s1") {
  student(who);
  const attemptId = await dal.startAttempt(testId);
  const opened = await dal.openAttempt(attemptId);
  if (opened.finished) throw new Error("finished");
  const answers = opened.questions.reduce((all, q, i) => ({ ...all, ...position(opened, i, (i < right ? RIGHT : WRONG)[q.text]!) }), {});
  await dal.submitAttempt(attemptId, answers);
  return attemptId;
}

const topical = (over: Partial<dal.TestInput> = {}) => published({ source: TOPICAL, ...over });

describe("topics and explanations", () => {
  it("stay on the server while the test runs and while the right answers are hidden", async () => {
    const testId = await topical({ showAnswers: "never" });
    student();
    const attemptId = await dal.startAttempt(testId);
    const opened = await dal.openAttempt(attemptId);
    expect(JSON.stringify(opened)).not.toMatch(/Arithmetic|Geography|Two and two|1929/);
    await dal.submitAttempt(attemptId, {});
    const { attempt } = await dal.getMyTest(testId);
    expect(attempt).toMatchObject({ review: null });
    // The picture by topic says nothing about which option was right, so it is shown anyway.
    expect(attempt).toMatchObject({ topics: [{ topic: "Arithmetic", correct: 0, total: 1, percent: 0 }, { topic: "Geography", correct: 0, total: 1, percent: 0 }] });
    expect(JSON.stringify(attempt)).not.toMatch(/Two and two|1929/);
  });

  it("come with the right answers once the student may see them", async () => {
    const testId = await topical({ showAnswers: "submit" });
    await take(testId, 1);
    const { attempt } = await dal.getMyTest(testId);
    expect(attempt).toMatchObject({
      topics: [{ topic: "Arithmetic", percent: 100 }, { topic: "Geography", percent: 0 }],
      review: [
        { topic: "Arithmetic", explanation: "Two and two make four." },
        { topic: "Geography", explanation: "Dushanbe has been the capital since 1929." },
      ],
    });
  });

  it("can be added or corrected after students started, while the questions stay locked", async () => {
    const testId = await published({ source: "?2+2?\n+four\n-five\n\n?Capital of Tajikistan?\n+Dushanbe\n-Khujand" });
    await take(testId, 1);
    teacher();
    await expect(dal.saveTest(testId, input({ source: TOPICAL }))).resolves.toBe(testId);
    await expect(dal.saveTest(testId, input({ source: TOPICAL.replace("-five", "-six") }))).rejects.toThrow("locked");
    expect((await dal.getTestResults(testId)).topics).toEqual([
      { topic: "Geography", correct: 0, total: 1, percent: 0 },
      { topic: "Arithmetic", correct: 1, total: 1, percent: 100 },
    ]);
  });

  it("show the teacher where the group is weak, counting each student's first attempt only", async () => {
    const testId = await topical({ retakes: true, passingPercent: 100 });
    const store = await getStore();
    await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "s2", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    await take(testId, 1, "s1");
    await take(testId, 2, "s1"); // the retake must not make the group look better than it was
    await take(testId, 0, "s2");
    teacher();
    expect((await dal.getTestResults(testId)).topics).toEqual([
      { topic: "Geography", correct: 0, total: 2, percent: 0 },
      { topic: "Arithmetic", correct: 1, total: 2, percent: 50 },
    ]);
  });
});

describe("retakes until the pass mark is reached", () => {
  it("keep one attempt unless the test asks for retakes", async () => {
    const testId = await topical({ passingPercent: 100 });
    const first = await take(testId, 0);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ canRetake: false, mastered: false, no: 1 });
    expect(await dal.startAttempt(testId)).toBe(first);
  });

  it("start a new attempt below the mark and stop once it is reached", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    const first = await take(testId, 1);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ no: 1, percent: 50, canRetake: true, mastered: false, bestPercent: 50 });

    const second = await take(testId, 2);
    expect(second).not.toBe(first);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ no: 2, attemptsUsed: 2, percent: 100, passed: true, mastered: true, canRetake: false });
    // Done: pressing "start" again only shows the result.
    expect(await dal.startAttempt(testId)).toBe(second);
    expect((await (await getStore()).attempts.count({ testId, studentId: "s1" }))).toBe(2);
  });

  it("keep the best result: a worse retake does not take mastery away", async () => {
    const testId = await topical({ passingPercent: 50, retakes: true });
    await take(testId, 0);
    await take(testId, 1);
    // 50% reaches the mark of 50: mastered, so a third attempt is not offered even though it could be better.
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ mastered: true, canRetake: false });
    const rows = (await dal.listMyTests()).filter((r) => r.id === testId);
    expect(rows).toEqual([expect.objectContaining({ percent: 50, mastered: true, canRetake: false, attempts: 2 })]);
  });

  it("respect the number of attempts the teacher allows", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true, maxAttempts: 2 });
    await take(testId, 0);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ canRetake: true });
    await take(testId, 0);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ no: 2, canRetake: false });
  });

  it("wait until an open answer is graded, and need a pass mark at all", async () => {
    const testId = await published({ passingPercent: 100, retakes: true });
    const { attemptId, opened } = await running(testId);
    await dal.submitAttempt(attemptId, { [opened.questions[2]!.id]: "Stability" });
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ pending: true, canRetake: false });
    teacher();
    await dal.gradeAnswer(testId, attemptId, opened.questions[2]!.id, 0, "");
    student();
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ pending: false, canRetake: true });

    teacher();
    const noMark = await dal.saveTest(null, input({ source: TOPICAL, passingPercent: undefined, retakes: true }));
    await dal.setTestStatus(noMark, "published");
    await take(noMark, 0);
    expect((await dal.getMyTest(noMark)).attempt).toMatchObject({ canRetake: false });
    expect((await dal.getMyTest(noMark)).info).toMatchObject({ retakes: false });
  });

  it("leave an attempt stopped for violations to the teacher, who lifts it by deleting the attempt", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    student();
    const attemptId = await dal.startAttempt(testId);
    for (const reason of ["left_exam_area", "focus_lost", "window_resized"]) await dal.reportViolation(attemptId, reason);
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ state: "stopped", canRetake: false });
    teacher();
    await dal.resetAttempt(testId, attemptId);
    student();
    expect((await dal.getMyTest(testId)).attempt).toBeNull();
  });

  it("are not offered once the test is closed", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    await take(testId, 0);
    teacher();
    await dal.setTestStatus(testId, "closed");
    student();
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ canRetake: false });
    expect((await dal.listMyTests())[0]).toMatchObject({ canRetake: false });
  });

  it("survive a double tap and a deleted earlier attempt", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    const first = await take(testId, 0);
    const second = await take(testId, 0);
    student();
    const [a, b] = await Promise.all([dal.startAttempt(testId), dal.startAttempt(testId)]);
    expect(a).toBe(b);
    const store = await getStore();
    expect((await store.attempts.find({ testId, studentId: "s1" })).map((x) => x.no).sort()).toEqual([1, 2, 3]);

    teacher();
    await dal.resetAttempt(testId, first);
    await dal.resetAttempt(testId, second);
    student();
    // Attempt 3 is still running: it is simply resumed, and its number is not reused.
    expect(await dal.startAttempt(testId)).toBe(a);
    expect((await store.attempts.find({ testId, studentId: "s1" })).map((x) => x.no)).toEqual([3]);
  });

  it("show the teacher one row per student with the best attempt, and let them move between attempts", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    const store = await getStore();
    await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "s2", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    const first = await take(testId, 1);
    await take(testId, 2);
    teacher();
    const results = await dal.getTestResults(testId);
    expect(results.test).toMatchObject({ retakes: true });
    expect(results.rows).toEqual([
      expect.objectContaining({ studentId: "s1", state: "finished", percent: 100, attempts: 2, mastered: true }),
      expect.objectContaining({ studentId: "s2", state: "notStarted", attempts: 0, mastered: false }),
    ]);
    expect((await dal.listManagedTests())[0]).toMatchObject({ taken: 1, average: 100 });
    const attempt = await dal.getAttemptForTeacher(testId, first);
    expect(attempt).toMatchObject({ no: 1, percent: 50 });
    expect(attempt.siblings.map((x) => [x.no, x.percent])).toEqual([[1, 50], [2, 100]]);
  });

  it("put the test on the student's Today panel until it is mastered", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    await (await getStore()).courses.update({ id: "c1" }, { $set: { modules: [] } }); // the panel also looks for the next lesson
    student();
    expect((await getStudentToday()).tests).toEqual([expect.objectContaining({ id: testId, inProgress: false, retake: false })]);
    await take(testId, 1);
    expect((await getStudentToday()).tests).toEqual([expect.objectContaining({ id: testId, inProgress: false, retake: true })]);
    await take(testId, 2);
    expect((await getStudentToday()).tests).toEqual([]);
  });

  it("read an attempt saved before retakes existed as the first one", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    const store = await getStore();
    const id = await take(testId, 0);
    await store.attempts.update({ id }, { $unset: { no: true } });
    expect((await dal.getMyTest(testId)).attempt).toMatchObject({ no: 1, canRetake: true });
    await take(testId, 1);
    expect((await store.attempts.find({ testId }, { fields: ["no"] })).map((a) => a.no ?? 1).sort()).toEqual([1, 2]);
  });
});

describe("who still has to reach the pass mark", () => {
  const mentor = () => as("m1", "mentor");

  async function classWithMentor() {
    const store = await getStore();
    await store.courses.update({ id: "c1" }, { $set: { mentorIds: ["m1"] } });
    await store.users.insert({ id: "m1", name: "Mentor", email: "m1@x.test", role: "mentor", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
    await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "s2", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    await store.users.insert({ id: "s3", name: "s3", email: "s3@x.test", role: "student", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
    await store.enrollments.insert({ id: "e3", courseId: "c1", studentId: "s3", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    return store;
  }

  it("lists, for the mentor of the class, those below the mark first and those who have not tried last", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    await classWithMentor();
    await take(testId, 2, "s1"); // mastered
    await take(testId, 1, "s2"); // tried, below
    mentor();
    expect(await dal.listMastery()).toEqual([
      {
        id: "c1",
        title: "ММТ",
        tests: [
          {
            id: testId,
            title: "Biology 1",
            passingPercent: 100,
            mastered: 1,
            total: 3,
            behind: [
              expect.objectContaining({ studentId: "s2", state: "below", best: 50, attempts: 1 }),
              expect.objectContaining({ studentId: "s3", state: "notStarted", best: null, attempts: 0 }),
            ],
          },
        ],
      },
    ]);
  });

  it("drops a student from the list once a retake reaches the mark, and shows nothing for tests without one", async () => {
    const testId = await topical({ passingPercent: 100, retakes: true });
    await topical({ title: "No mark", passingPercent: undefined });
    await classWithMentor();
    await take(testId, 1, "s2");
    await take(testId, 2, "s2");
    mentor();
    const [course] = await dal.listMastery();
    expect(course!.tests).toHaveLength(1);
    expect(course!.tests[0]!.behind.map((b) => b.studentId)).toEqual(["s1", "s3"]);
    expect(course!.tests[0]!.behind.map((b) => b.studentId)).not.toContain("s2");
  });

  it("is limited to the mentor's own courses, and is closed to students", async () => {
    await topical({ passingPercent: 100 });
    const store = await classWithMentor();
    await store.courses.insert({ id: "c2", title: "Other", instructorId: "teacher", status: "published", studentsCount: 0 } as never);
    await store.users.insert({ id: "m2", name: "Other mentor", email: "m2@x.test", role: "mentor", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
    as("m2", "mentor");
    expect(await dal.listMastery()).toEqual([]);
    student();
    await expect(dal.listMastery()).rejects.toThrow();
  });
});
