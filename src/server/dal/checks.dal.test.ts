import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types";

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

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { notifyUsers } from "@/server/notify";
import { getCalendarBundle, getStreak, listTeacherSessions } from "./calendar.dal";
import * as dal from "./checks.dal";
import { saveTest, startAttempt, submitAttempt } from "./tests.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const T0 = new Date("2026-12-14T10:00:00.000Z");
const DAY = 24 * 60;
const clock = (minutesFromStart: number) => vi.setSystemTime(new Date(T0.getTime() + minutesFromStart * 60_000));

/** The calendar page's data for the days around the lesson: what is in view, and what is coming up. */
const calendar = () => getCalendarBundle({ fromKey: "2026-12-13", toKey: "2026-12-15" });

/** Three questions; the right option is the second one in each. */
const SOURCE = ["?Which organ pumps blood?", "-Liver", "+Heart", "-Lung", "", "?Which gas do we breathe in?", "-Helium", "+Oxygen", "-Argon", "", "?How many chambers has the heart?", "-Two", "-Three", "+Four"].join("\n");

async function addSession(id: string, minutesFromStart = 0, over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id, courseId: "c1", title: `Lesson ${id}`, startsAt: new Date(T0.getTime() + minutesFromStart * 60_000).toISOString(), durationMin: 60, room: "In the app", status: "scheduled", ...over } as never);
}

/** A finished attempt, as if the student had answered `right` of the three questions correctly. */
async function finish(testId: string, studentId: string, right: number, at = T0.toISOString(), no = 1) {
  const { attempts, tests } = await getStore();
  const ids = ["q1", "q2", "q3"];
  await attempts.insert({
    id: `a_${testId}_${studentId}_${no}`,
    testId,
    courseId: "c1",
    sessionId: (await tests.findOne({ id: testId }, { fields: ["sessionId"] }))?.sessionId,
    studentId,
    no,
    status: "finished",
    items: ids.map((q) => ({ q, o: [0, 1, 2] })),
    answers: Object.fromEntries(ids.map((q, i) => [q, i < right ? (q === "q3" ? 2 : 1) : 0])),
    texts: {},
    violations: [],
    seen: true,
    startedAt: at,
    deadlineAt: at,
    finishedAt: at,
    flagged: false,
    scored: true,
    total: 3,
    autoScore: right,
    score: right,
    pending: false,
    grades: {},
  } as never);
}

/** The teacher writes the check of a lesson and the mentor opens it. Returns the test's id. */
async function openCheck(sessionId: string) {
  as("teacher", "teacher");
  const id = await dal.saveSessionCheck(sessionId, SOURCE);
  await dal.setSessionCheckStatus(sessionId, "published");
  return id;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  clock(0);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 0, modules: [], lessonsCount: 0, minutes: 0, price: 0 } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "other", status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["teacher", "teacher"], ["other", "teacher"], ["mentor", "mentor"], ["mentor2", "mentor"], ["anna", "student"], ["bek", "student"], ["carl", "student"]] as const) {
    await store.users.insert({ id, name: id[0]!.toUpperCase() + id.slice(1), email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
  }
  for (const studentId of ["carl", "anna", "bek"]) await store.enrollments.insert({ id: `e_${studentId}`, courseId: "c1", studentId, lessonsDone: 0, enrolledAt: new Date().toISOString() });
  await addSession("s1");
  vi.mocked(notifyUsers).mockClear();
});
afterEach(() => vi.useRealTimers());

describe("writing the check of a lesson", () => {
  it("is one test per lesson with the settings fixed, and saving again updates it", async () => {
    as("teacher", "teacher");
    const id = await dal.saveSessionCheck("s1", SOURCE);
    const { tests } = await getStore();
    expect(await tests.findOne({ id })).toMatchObject({ sessionId: "s1", courseId: "c1", title: "Lesson s1", status: "draft", questionCount: 3, showAnswers: "submit", proctored: false, shuffleQuestions: true, shuffleOptions: true, timeLimitMin: 5 });

    expect((await tests.findOne({ id }))?.retakes).toBeFalsy(); // a check is taken once
    expect(await dal.saveSessionCheck("s1", SOURCE.split("\n\n").slice(0, 2).join("\n\n"))).toBe(id);
    expect(await tests.count({ sessionId: "s1" })).toBe(1);
    expect((await tests.findOne({ id }))?.questionCount).toBe(2);
  });

  it("keeps the unique key honest: a second check for the lesson, or one for another course's lesson, is refused", async () => {
    as("teacher", "teacher");
    await dal.saveSessionCheck("s1", SOURCE);
    const input = { courseId: "c1", title: "x", timeLimitMin: 5, shuffleQuestions: true, shuffleOptions: true, showAnswers: "submit" as const, proctored: false, maxViolations: 3, source: SOURCE };
    await expect(saveTest(null, { ...input, sessionId: "s1" })).rejects.toMatchObject({ code: "sessionTaken" });
    await addSession("s2", 0, { courseId: "c2" });
    await expect(saveTest(null, { ...input, sessionId: "s2" })).rejects.toMatchObject({ code: "noSession" });
    await expect(saveTest(null, { ...input, sessionId: "nope" })).rejects.toMatchObject({ code: "noSession" });
  });

  it("keeps the explanation line under a question, to be shown with the right answer", async () => {
    as("teacher", "teacher");
    const id = await dal.saveSessionCheck("s1", "?Which organ pumps blood?\n-Liver\n+Heart\n-Lung\nExplanation: The heart muscle pushes blood into the vessels.");
    expect((await (await getStore()).tests.findOne({ id }))?.questions[0]?.explanation).toBe("The heart muscle pushes blood into the vessels.");
  });

  it("takes questions with options only, because every answer is scored at once", async () => {
    as("teacher", "teacher");
    await expect(dal.saveSessionCheck("s1", "?Describe how aspirin works.\n+It blocks an enzyme.")).rejects.toMatchObject({ code: "choiceOnly" });
    await expect(dal.saveSessionCheck("s1", "nothing to read here")).rejects.toMatchObject({ code: "noQuestions" });
  });

  it("is the course teacher's job: a mentor, a student or another teacher cannot write it", async () => {
    for (const [id, role] of [["mentor", "mentor"], ["anna", "student"], ["other", "teacher"]] as const) {
      as(id, role);
      await expect(dal.saveSessionCheck("s1", SOURCE)).rejects.toThrow();
    }
    expect(await (await getStore()).tests.count({})).toBe(0);
  });

  it("freezes the questions once a student has started, and the check cannot be moved to another course", async () => {
    const id = await openCheck("s1");
    await finish(id, "anna", 3);
    await expect(dal.saveSessionCheck("s1", SOURCE.split("\n\n").slice(0, 2).join("\n\n"))).rejects.toMatchObject({ code: "locked" });
    await expect(saveTest(id, { courseId: "c2", title: "x", timeLimitMin: 5, shuffleQuestions: true, shuffleOptions: true, showAnswers: "submit", proctored: false, maxViolations: 3, source: SOURCE })).rejects.toThrow();
  });
});

describe("opening the check for the room", () => {
  it("lets the mentor open and close it in the lesson's window, and tells the students once", async () => {
    as("teacher", "teacher");
    const id = await dal.saveSessionCheck("s1", SOURCE);
    as("mentor", "mentor");
    await dal.setSessionCheckStatus("s1", "published");
    const { tests } = await getStore();
    expect((await tests.findOne({ id }))?.status).toBe("published");
    expect(notifyUsers).toHaveBeenCalledTimes(1);
    const [who, message] = vi.mocked(notifyUsers).mock.calls[0]!;
    expect([...who].sort()).toEqual(["anna", "bek", "carl"]);
    expect(message).toEqual({ kind: "test-new", params: { course: "ММТ", title: "Lesson s1" }, url: `/dashboard/tests/${id}` });

    await dal.setSessionCheckStatus("s1", "published"); // a second tap changes nothing
    await dal.setSessionCheckStatus("s1", "closed");
    expect((await tests.findOne({ id }))?.status).toBe("closed");
    await dal.setSessionCheckStatus("s1", "published"); // opening again does not tell everyone again
    expect(notifyUsers).toHaveBeenCalledTimes(1);
  });

  it("follows the register's window for a mentor, but not for the teacher", async () => {
    as("teacher", "teacher");
    await dal.saveSessionCheck("s1", SOURCE);
    as("mentor", "mentor");
    clock(-16);
    await expect(dal.setSessionCheckStatus("s1", "published")).rejects.toMatchObject({ code: "tooEarly" });
    clock(-15);
    await expect(dal.setSessionCheckStatus("s1", "published")).resolves.toBeUndefined();
    clock(60 + DAY + 1);
    await expect(dal.setSessionCheckStatus("s1", "closed")).rejects.toMatchObject({ code: "closed" });
    as("teacher", "teacher");
    await expect(dal.setSessionCheckStatus("s1", "closed")).resolves.toBeUndefined();
  });

  it("refuses a lesson with no check, a cancelled lesson, and people who are not on this class", async () => {
    as("mentor", "mentor");
    await expect(dal.setSessionCheckStatus("s1", "published")).rejects.toMatchObject({ code: "noCheck" });
    as("teacher", "teacher");
    await dal.saveSessionCheck("s1", SOURCE);
    for (const [id, role] of [["mentor2", "mentor"], ["other", "teacher"], ["anna", "student"]] as const) {
      as(id, role);
      await expect(dal.setSessionCheckStatus("s1", "published")).rejects.toThrow();
      await expect(dal.getSessionCheck("s1")).rejects.toThrow();
    }
    await (await getStore()).sessions.update({ id: "s1" }, { $set: { status: "cancelled" } });
    as("teacher", "teacher");
    await expect(dal.setSessionCheckStatus("s1", "published")).rejects.toMatchObject({ code: "cancelled" });
  });
});

describe("the lesson's screen", () => {
  it("shows the whole class with the register, the result of each and where the class went wrong", async () => {
    const id = await openCheck("s1");
    const { attendance } = await getStore();
    await attendance.insert({ id: "m1", sessionId: "s1", courseId: "c1", studentId: "anna", status: "present", markedBy: "mentor", markedAt: T0.toISOString() } as never);
    await attendance.insert({ id: "m2", sessionId: "s1", courseId: "c1", studentId: "bek", status: "absent", markedBy: "mentor", markedAt: T0.toISOString() } as never);
    await finish(id, "anna", 3);
    await finish(id, "bek", 1);

    const teacher = await dal.getSessionCheck("s1");
    expect(teacher.canEdit).toBe(true);
    expect(teacher.test).toMatchObject({ id, status: "published", questions: 3, started: true });
    expect(teacher.test?.source).toContain("Heart");
    expect(teacher.summary).toEqual({ enrolled: 3, started: 2, finished: 2, average: 67 });
    expect(teacher.rows.map((r) => [r.name, r.attendance, r.state, r.percent])).toEqual([
      ["Anna", "present", "finished", 100],
      ["Bek", "absent", "finished", 33],
      ["Carl", undefined, "notStarted", null],
    ]);
    // q1 was answered right by Anna only; q2 and q3 by nobody but her too: the class's weak spot is first.
    expect(teacher.hardest[0]).toMatchObject({ asked: 2, correct: 50 });

    as("mentor", "mentor");
    const mentor = await dal.getSessionCheck("s1");
    expect(mentor.canEdit).toBe(false);
    expect(mentor.test?.source).toBeUndefined(); // the questions hold the right answers
    expect(mentor.rows).toHaveLength(3);
  });
});

describe("the register's four marks and retakes", () => {
  it("counts 'late' as being in the room and 'excused' as not held against the student", async () => {
    await openCheck("s1");
    const { attendance } = await getStore();
    for (const [studentId, status] of [["anna", "late"], ["bek", "excused"], ["carl", "present"]] as const) {
      await attendance.insert({ id: `m_${studentId}`, sessionId: "s1", courseId: "c1", studentId, status, markedBy: "mentor", markedAt: T0.toISOString() } as never);
    }
    as("teacher", "teacher");
    expect((await dal.getSessionCheck("s1")).rows.map((r) => [r.name, r.attendance])).toEqual([["Anna", "late"], ["Bek", "excused"], ["Carl", "present"]]);
    const progress = await dal.getCourseCheckProgress("c1");
    expect(progress.checks[0]!.present).toBe(2); // Anna was late, Carl was there; Bek was excused
    const skipped = Object.fromEntries(progress.students.map((s) => [s.name, s.skipped]));
    expect(skipped).toEqual({ Anna: 1, Bek: 0, Carl: 1 });
  });

  it("reads the best attempt of a student who retook, and counts the student once", async () => {
    const id = await openCheck("s1");
    await finish(id, "anna", 1, T0.toISOString(), 1);
    await finish(id, "anna", 3, T0.toISOString(), 2);
    await finish(id, "bek", 2);

    const sheet = await dal.getSessionCheck("s1");
    expect(sheet.summary).toEqual({ enrolled: 3, started: 2, finished: 2, average: 84 });
    expect(sheet.rows.find((r) => r.name === "Anna")?.percent).toBe(100);
    expect((await dal.getCourseCheckProgress("c1")).students.find((s) => s.name === "Anna")).toMatchObject({ taken: 1, average: 100 });
    as("anna", "student");
    expect((await dal.getMyCheckProgress()).items.map((i) => i.percent)).toEqual([100]);
  });
});

describe("the calendar and the lessons table", () => {
  it("shows the teacher how the class did and the student their own state", async () => {
    const id = await openCheck("s1");
    await finish(id, "anna", 2);
    await finish(id, "bek", 3);

    as("teacher", "teacher");
    const { events, upcoming } = await calendar();
    expect(events.find((e) => e.id === "s1")?.check).toEqual({ kind: "class", testId: id, status: "published", finished: 2, enrolled: 3, average: 84 });
    expect(upcoming.find((e) => e.id === "s1")?.check).toMatchObject({ kind: "class", finished: 2, average: 84 });
    expect((await listTeacherSessions()).find((s) => s.id === "s1")?.check).toMatchObject({ testId: id, finished: 2, average: 84 });

    as("anna", "student");
    expect((await calendar()).events.find((e) => e.id === "s1")?.check).toEqual({ kind: "mine", testId: id, status: "published", state: "finished", percent: 67 });
    as("carl", "student");
    expect((await calendar()).events.find((e) => e.id === "s1")?.check).toMatchObject({ kind: "mine", state: "open", percent: null });
    expect((await calendar()).upcoming.find((e) => e.id === "s1")?.check).toMatchObject({ kind: "mine", state: "open" });
  });

  it("keeps a check nobody has opened out of the students' sight", async () => {
    as("teacher", "teacher");
    await dal.saveSessionCheck("s1", SOURCE);
    as("anna", "student");
    expect((await calendar()).events.find((e) => e.id === "s1")?.check).toBeUndefined();
    as("teacher", "teacher");
    expect((await calendar()).events.find((e) => e.id === "s1")?.check).toMatchObject({ kind: "class", status: "draft", finished: 0 });
  });
});

describe("the streak", () => {
  it("counts the day a student finished a check, and not a day they only opened it", async () => {
    const id = await openCheck("s1");
    as("anna", "student");
    expect((await getStreak()).days).toBe(0);
    await finish(id, "anna", 2);
    expect(await getStreak()).toMatchObject({ days: 1 });
  });
});

describe("a real attempt", () => {
  it("is marked with its lesson when it starts, and only a finished one counts for the streak and the student's line", async () => {
    const id = await openCheck("s1");
    as("anna", "student");
    const attemptId = await startAttempt(id);
    expect(await (await getStore()).attempts.findOne({ id: attemptId })).toMatchObject({ sessionId: "s1", testId: id, no: 1 });
    expect((await getStreak()).days).toBe(0); // started is not finished
    expect((await dal.getMyCheckProgress()).items).toHaveLength(0);

    await submitAttempt(attemptId, {});
    expect(await getStreak()).toMatchObject({ days: 1 });
    expect((await dal.getMyCheckProgress()).items).toMatchObject([{ title: "Lesson s1", percent: 0 }]);

    as("teacher", "teacher");
    expect((await dal.getSessionCheck("s1")).rows.find((r) => r.name === "Anna")).toMatchObject({ state: "finished", percent: 0 });
  });

  it("is not marked on an ordinary test, so nothing else leaks into the streak", async () => {
    as("teacher", "teacher");
    const id = await saveTest(null, { courseId: "c1", title: "Unit test", timeLimitMin: 10, shuffleQuestions: false, shuffleOptions: false, showAnswers: "never", proctored: false, maxViolations: 3, source: SOURCE });
    await (await getStore()).tests.update({ id }, { $set: { status: "published" } });
    as("anna", "student");
    const attemptId = await startAttempt(id);
    await submitAttempt(attemptId, {});
    expect((await (await getStore()).attempts.findOne({ id: attemptId }))?.sessionId).toBeUndefined();
    expect((await getStreak()).days).toBe(0);
  });
});

describe("progress over time", () => {
  it("lays the class out against the latest checks, with averages, a trend and who skipped", async () => {
    await addSession("s2", DAY);
    await addSession("s3", 2 * DAY);
    const t1 = await openCheck("s1");
    const t2 = await openCheck("s2");
    const t3 = await openCheck("s3");
    const { attendance } = await getStore();
    await attendance.insert({ id: "m1", sessionId: "s2", courseId: "c1", studentId: "carl", status: "present", markedBy: "mentor", markedAt: T0.toISOString() } as never);
    await attendance.insert({ id: "m2", sessionId: "s2", courseId: "c1", studentId: "bek", status: "absent", markedBy: "mentor", markedAt: T0.toISOString() } as never);
    for (const [test, right] of [[t1, 1], [t2, 2], [t3, 3]] as const) await finish(test, "anna", right);
    await finish(t1, "bek", 3);

    as("teacher", "teacher");
    const progress = await dal.getCourseCheckProgress("c1");
    expect(progress.checks.map((c) => [c.sessionId, c.finished, c.enrolled, c.average, c.present])).toEqual([
      ["s1", 2, 3, 67, 0],
      ["s2", 1, 3, 67, 1],
      ["s3", 1, 3, 100, 0],
    ]);
    const byName = Object.fromEntries(progress.students.map((s) => [s.name, s]));
    expect(byName.Anna).toMatchObject({ taken: 3, average: 67, trend: "up", skipped: 0 });
    expect(byName.Anna!.cells.map((c) => c.percent)).toEqual([33, 67, 100]);
    expect(byName.Bek).toMatchObject({ taken: 1, average: 100, trend: null });
    expect(byName.Bek!.cells[1]).toMatchObject({ percent: null, state: "notStarted", attendance: "absent" });
    expect(byName.Carl).toMatchObject({ taken: 0, average: null, skipped: 1 }); // was in the room for s2 and did not take the check

    expect((await dal.getCourseCheckProgress("c1", 2)).checks.map((c) => c.sessionId)).toEqual(["s2", "s3"]);
  });

  it("is for the course's own teacher only, and says nothing when no check was opened", async () => {
    as("teacher", "teacher");
    await dal.saveSessionCheck("s1", SOURCE); // written but never opened
    expect(await dal.getCourseCheckProgress("c1")).toEqual({ checks: [], students: [] });
    for (const [id, role] of [["other", "teacher"], ["mentor", "mentor"], ["anna", "student"]] as const) {
      as(id, role);
      await expect(dal.getCourseCheckProgress("c1")).rejects.toThrow();
    }
  });

  it("gives a student their own line, newest results last", async () => {
    await addSession("s2", DAY);
    const t1 = await openCheck("s1");
    const t2 = await openCheck("s2");
    await finish(t1, "anna", 1, new Date(T0.getTime()).toISOString());
    await finish(t2, "anna", 3, new Date(T0.getTime() + DAY * 60_000).toISOString());
    as("anna", "student");
    const mine = await dal.getMyCheckProgress();
    expect(mine.items.map((i) => [i.title, i.percent, i.courseTitle])).toEqual([["Lesson s1", 33, "ММТ"], ["Lesson s2", 100, "ММТ"]]);
    expect(mine.average).toBe(67);
    expect(mine.trend).toBeNull(); // two results are not yet a trend
  });
});
