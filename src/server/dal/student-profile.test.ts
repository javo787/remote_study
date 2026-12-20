import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { getMyClass } from "./class.dal";
import { getStudentProfile } from "./student-profile.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const NOW = Date.parse("2026-12-17T10:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const s = await getStore();
  const person = (id: string, role: Role, extra: Record<string, unknown> = {}) => s.users.insert({ id, name: id[0]!.toUpperCase() + id.slice(1), email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: iso(NOW), hue: 0, ...extra } as never);
  await person("t1", "teacher");
  await person("t2", "teacher");
  await person("lead", "senior");
  await person("t3", "teacher", { leadId: "lead" });
  await person("m1", "mentor");
  await person("admin", "admin");
  await person("ann", "student");
  await person("bek", "student");
  const course = (id: string, instructorId: string, mentorIds: string[] = []) => s.courses.insert({ id, title: id, instructorId, mentorIds, status: "published", studentsCount: 0, lessonsCount: 4, modules: [], minutes: 0, price: 0 } as never);
  await course("c1", "t1", ["m1"]);
  await course("c2", "t2");
  await course("c3", "t3");
  await s.enrollments.insert({ id: "e1", courseId: "c1", studentId: "ann", lessonsDone: 2, enrolledAt: iso(NOW - 10 * DAY) }, { id: "e2", courseId: "c1", studentId: "bek", lessonsDone: 0, enrolledAt: iso(NOW - 10 * DAY) }, { id: "e3", courseId: "c2", studentId: "ann", lessonsDone: 1, enrolledAt: iso(NOW - 5 * DAY) }, { id: "e4", courseId: "c3", studentId: "ann", lessonsDone: 0, enrolledAt: iso(NOW - DAY) });

  // Ann on c1: three lessons (present, late with a note, absent), one assignment graded 8/10 and one never handed in, two tests.
  for (const [i, [status, remark]] of ([["present", undefined], ["late", "bus was late"], ["absent", "on the phone"]] as const).entries()) {
    await s.sessions.insert({ id: `s${i}`, courseId: "c1", title: `Lesson ${i}`, startsAt: iso(NOW - (5 - i) * DAY), durationMin: 60, room: "r", status: "ended" } as never);
    await s.attendance.insert({ id: `a${i}`, sessionId: `s${i}`, courseId: "c1", studentId: "ann", status, ...(remark ? { remark } : {}), markedBy: "m1", markedAt: iso(NOW) } as never);
  }
  await s.assignments.insert({ id: "hw1", courseId: "c1", title: "Essay", dueAt: iso(NOW - 3 * DAY), maxScore: 10, status: "open" }, { id: "hw2", courseId: "c1", title: "Problems", dueAt: iso(NOW - DAY), maxScore: 10, status: "open" });
  await s.submissions.insert({ id: "sub1", assignmentId: "hw1", studentId: "ann", submittedAt: iso(NOW - 4 * DAY), state: "graded", score: 8 } as never);
  await s.tests.insert({ id: "tt1", courseId: "c1", title: "Mock 1", status: "published", questionCount: 10, questions: [] } as never, { id: "tt2", courseId: "c1", title: "Mock 2", status: "published", questionCount: 10, questions: [] } as never);
  await s.attempts.insert(
    { id: "at1", testId: "tt1", courseId: "c1", studentId: "ann", status: "finished", scored: true, total: 10, score: 3, flagged: true, violations: [{ reason: "blur", at: iso(NOW) }], pending: false, finishedAt: iso(NOW - 2 * DAY) } as never,
    { id: "at2", testId: "tt2", courseId: "c1", studentId: "ann", status: "finished", scored: true, total: 10, score: 5, flagged: false, violations: [], pending: false, finishedAt: iso(NOW - DAY) } as never,
  );
  await s.lessonLog.insert({ id: "ll1", studentId: "ann", courseId: "c1", lessonId: "l1", title: "L", at: iso(NOW - 2 * DAY), durationMin: 30, expireAt: new Date(NOW + DAY) } as never);
});

describe("a student's page for the teacher", () => {
  it("gathers progress, the register with the mentor's notes, homework and tests for each of the teacher's courses", async () => {
    as("t1", "teacher");
    const p = await getStudentProfile("ann", NOW);
    expect(p.student).toEqual({ id: "ann", name: "Ann", hue: 0 }); // no e-mail for a teacher
    expect(p.courses.map((c) => c.id)).toEqual(["c1"]); // c2 and c3 belong to other teachers

    const c = p.courses[0]!;
    expect(c).toMatchObject({ lessonsDone: 2, lessons: 4, lastLessonAt: iso(NOW - 2 * DAY) });
    expect(c.attendance).toMatchObject({ present: 2, late: 1, absent: 1, marked: 3, rate: 50 }); // 1.5 of 3
    expect(c.recent.map((r) => [r.title, r.status, r.remark])).toEqual([["Lesson 2", "absent", "on the phone"], ["Lesson 1", "late", "bus was late"], ["Lesson 0", "present", undefined]]);
    expect(c.homework.map((h) => [h.id, h.status, h.score])).toEqual([["hw2", "missing", undefined], ["hw1", "graded", 8]]);
    expect(c.tests.map((x) => [x.title, x.percent, x.flagged])).toEqual([["Mock 2", 50, false], ["Mock 1", 30, true]]);
    expect(c.flags).toEqual(["lowAttendance", "missingWork", "lowScores", "flaggedTest"]);
  });

  it("lists every attempt but judges a retaken test by its best one", async () => {
    const s = await getStore();
    // Ann retook Mock 1 (30%, left the page) and reached 90%.
    await s.attempts.insert({ id: "at3", testId: "tt1", courseId: "c1", studentId: "ann", no: 2, status: "finished", scored: true, total: 10, score: 9, flagged: false, violations: [], pending: false, finishedAt: iso(NOW) } as never);
    as("t1", "teacher");
    const c = (await getStudentProfile("ann", NOW)).courses[0]!;
    expect(c.tests.map((x) => [x.title, x.percent])).toEqual([["Mock 1", 90], ["Mock 2", 50], ["Mock 1", 30]]);
    // (90 + 50) / 2 = 70: no longer a low score. The first try was still caught leaving the page.
    expect(c.flags).not.toContain("lowScores");
    expect(c.flags).toContain("flaggedTest");
  });

  it("raises the same flags as the mentor's class view for the same students", async () => {
    as("m1", "mentor");
    const seen = (await getMyClass(NOW))[0]!.students;
    expect(seen.map((x) => x.id).sort()).toEqual(["ann", "bek"]);
    as("t1", "teacher");
    for (const s of seen) expect((await getStudentProfile(s.id, NOW)).courses[0]!.flags, s.name).toEqual(s.flags);
    expect(seen.find((x) => x.id === "bek")!.flags).toEqual(["missingWork", "notStarted"]); // not just an empty list on both sides
  });

  it("shows only what the teacher runs; a senior teacher sees the team's, an admin sees all and the e-mail", async () => {
    as("t2", "teacher");
    expect((await getStudentProfile("ann", NOW)).courses.map((c) => c.id)).toEqual(["c2"]);
    as("lead", "senior");
    expect((await getStudentProfile("ann", NOW)).courses.map((c) => c.id)).toEqual(["c3"]); // t3 is on the team
    as("admin", "admin");
    const all = await getStudentProfile("ann", NOW);
    expect(all.courses.map((c) => c.id).sort()).toEqual(["c1", "c2", "c3"]);
    expect(all.student.email).toBe("ann@x.test");
  });

  it("does not reveal whether a student exists to a teacher who does not teach them", async () => {
    as("t2", "teacher");
    await expect(getStudentProfile("bek", NOW)).rejects.toMatchObject({ name: "NotFoundError" }); // bek is only in t1's course
    await expect(getStudentProfile("nobody", NOW)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(getStudentProfile("t1", NOW)).rejects.toMatchObject({ name: "NotFoundError" }); // not a student
  });

  it("is closed to students and mentors", async () => {
    for (const [id, role] of [["ann", "student"], ["m1", "mentor"]] as Array<[string, Role]>) {
      as(id, role);
      await expect(getStudentProfile("ann", NOW)).rejects.toMatchObject({ name: "ForbiddenError" });
    }
  });
});
