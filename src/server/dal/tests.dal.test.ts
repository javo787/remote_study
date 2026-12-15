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
