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
import { assignCourseToHub, assignMentorToHub, createHub, getHubsOverview, setHubArchived, updateHub } from "./hubs.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const NOW = Date.parse("2026-12-17T10:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const s = await getStore();
  for (const [id, role] of [["t1", "teacher"], ["m1", "mentor"], ["m2", "mentor"], ["admin", "admin"], ["ann", "student"], ["bek", "student"], ["cal", "student"]] as Array<[string, Role]>) {
    await s.users.insert({ id, name: id[0]!.toUpperCase() + id.slice(1), email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: iso(NOW), hue: 0 } as never);
  }
  const course = (id: string, mentorIds: string[]) => s.courses.insert({ id, title: id, instructorId: "t1", mentorIds, status: "published", studentsCount: 0, lessonsCount: 4, modules: [], minutes: 0, price: 0 } as never);
  await course("c1", ["m1"]);
  await course("c2", ["m2"]);
  for (const [sid, cid] of [["ann", "c1"], ["bek", "c1"], ["cal", "c1"]]) await s.enrollments.insert({ id: `e_${sid}`, courseId: cid, studentId: sid, lessonsDone: sid === "cal" ? 0 : 2, enrolledAt: iso(NOW - 10 * DAY) });
  await s.enrollments.insert({ id: "e_other", courseId: "c2", studentId: "cal", lessonsDone: 1, enrolledAt: iso(NOW - DAY) });
});

describe("my class (the mentor's view)", () => {
  it("puts the students who need attention first, with the reasons", async () => {
    const s = await getStore();
    // Attendance: Bek misses lessons (1 of 3), Ann is fine.
    for (const [i, [a, b]] of [["present", "present"], ["present", "absent"], ["present", "absent"]].entries()) {
      await s.sessions.insert({ id: `s${i}`, courseId: "c1", title: `L${i}`, startsAt: iso(NOW - (5 - i) * DAY), durationMin: 60, room: "r", status: "ended" } as never);
      await s.attendance.insert({ id: `a${i}1`, sessionId: `s${i}`, courseId: "c1", studentId: "ann", status: a, markedBy: "m1", markedAt: iso(NOW) } as never, { id: `a${i}2`, sessionId: `s${i}`, courseId: "c1", studentId: "bek", status: b, markedBy: "m1", markedAt: iso(NOW) } as never);
    }
    // Homework: one assignment was due yesterday, only Ann handed it in (and it was graded 9/10).
    await s.assignments.insert({ id: "hw", courseId: "c1", title: "Essay", dueAt: iso(NOW - DAY), maxScore: 10, status: "open" });
    await s.submissions.insert({ id: "sub", assignmentId: "hw", studentId: "ann", submittedAt: iso(NOW - 2 * DAY), state: "graded", score: 9 });
    // Tests: Ann 80%, Bek 30% and flagged for leaving the page.
    await s.tests.insert({ id: "t", courseId: "c1", title: "T", status: "published", questionCount: 10, questions: [] } as never);
    await s.attempts.insert({ id: "at1", testId: "t", courseId: "c1", studentId: "ann", status: "finished", scored: true, total: 10, score: 8, flagged: false } as never, { id: "at2", testId: "t", courseId: "c1", studentId: "bek", status: "finished", scored: true, total: 10, score: 3, flagged: true } as never);

    as("m1", "mentor");
    const [cls] = await getMyClass(NOW);
    expect(cls).toMatchObject({ id: "c1", needAttention: 2 });
    expect(cls!.students.map((x) => [x.name, x.flags])).toEqual([
      ["Bek", ["lowAttendance", "missingWork", "lowScores", "flaggedTest"]],
      ["Cal", ["missingWork", "notStarted"]],
      ["Ann", []],
    ]);
    const ann = cls!.students.find((x) => x.name === "Ann")!;
    expect(ann).toMatchObject({ attendance: { present: 3, marked: 3, rate: 100 }, homework: { due: 1, missing: 0, avgPct: 90 }, tests: { taken: 1, avgPct: 80, flagged: 0 }, lessonsDone: 2, lessons: 4 });
    expect(JSON.stringify(cls)).not.toContain("@x.test"); // names only
  });

  it("judges a test the student retook by its best attempt, and counts it once", async () => {
    const s = await getStore();
    await s.tests.insert({ id: "t", courseId: "c1", title: "T", status: "published", questionCount: 10, questions: [] } as never);
    // Ann failed twice on the way to the pass mark (20%, 40%), then reached it (90%). Bek tried once (30%).
    const tried = (id: string, student: string, no: number, score: number) => ({ id, testId: "t", courseId: "c1", studentId: student, no, status: "finished", scored: true, total: 10, score, flagged: false }) as never;
    await s.attempts.insert(tried("a1", "ann", 1, 2), tried("a2", "ann", 2, 4), tried("a3", "ann", 3, 9), tried("b1", "bek", 1, 3));
    as("m1", "mentor");
    const students = (await getMyClass(NOW))[0]!.students;
    const ann = students.find((x) => x.name === "Ann")!;
    expect(ann.tests).toEqual({ taken: 1, avgPct: 90, flagged: 0 });
    expect(ann.flags).not.toContain("lowScores");
    expect(students.find((x) => x.name === "Bek")!.flags).toContain("lowScores");
  });

  it("does not count an excused lesson as a miss, nor one bad day as a pattern", async () => {
    const s = await getStore();
    for (const [i, status] of (["present", "excused", "excused"] as const).entries()) {
      await s.sessions.insert({ id: `s${i}`, courseId: "c1", title: `L${i}`, startsAt: iso(NOW - i * DAY), durationMin: 60, room: "r", status: "ended" } as never);
      await s.attendance.insert({ id: `a${i}`, sessionId: `s${i}`, courseId: "c1", studentId: "bek", status, markedBy: "m1", markedAt: iso(NOW) } as never);
    }
    as("m1", "mentor");
    const bek = (await getMyClass(NOW))[0]!.students.find((x) => x.name === "Bek")!;
    expect(bek.flags).not.toContain("lowAttendance");
  });

  it("shows a mentor only the classes they sit in", async () => {
    as("m2", "mentor");
    const mine = await getMyClass(NOW);
    expect(mine.map((c) => c.id)).toEqual(["c2"]);
    expect(mine[0]!.students.map((x) => x.name)).toEqual(["Cal"]);
  });

  it("is closed to everybody else", async () => {
    as("ann", "student");
    await expect(getMyClass(NOW)).rejects.toMatchObject({ name: "ForbiddenError" });
    as("t1", "teacher");
    await expect(getMyClass(NOW)).rejects.toMatchObject({ name: "ForbiddenError" });
    as("admin", "admin");
    expect(await getMyClass(NOW)).toEqual([]); // an admin sits in no room
  });
});

describe("hubs", () => {
  it("are managed by an admin only", async () => {
    for (const [id, role] of [["t1", "teacher"], ["m1", "mentor"], ["ann", "student"]] as Array<[string, Role]>) {
      as(id, role);
      await expect(createHub({ name: "Rudaki", city: "Dushanbe" })).rejects.toMatchObject({ name: "ForbiddenError" });
      await expect(getHubsOverview()).rejects.toMatchObject({ name: "ForbiddenError" });
    }
  });

  it("are created with a clean, unique name, renamed, closed and reopened", async () => {
    as("admin", "admin");
    const id = await createHub({ name: "  Rudaki   hub ", city: " Dushanbe " }, NOW);
    expect((await getHubsOverview()).hubs[0]).toMatchObject({ id, name: "Rudaki hub", city: "Dushanbe", status: "active" });
    await expect(createHub({ name: "RUDAKI HUB", city: "" })).rejects.toMatchObject({ code: "nameTaken" });
    const other = await createHub({ name: "Khujand", city: "" }, NOW);
    await expect(updateHub(other, { name: "rudaki hub", city: "" })).rejects.toMatchObject({ code: "nameTaken" });
    await updateHub(other, { name: "Khujand 2", city: "Sughd" });
    await setHubArchived(other, true);
    expect((await getHubsOverview()).hubs.map((h) => [h.name, h.status])).toEqual([["Rudaki hub", "active"], ["Khujand 2", "archived"]]); // closed ones go last
    await expect(assignMentorToHub("m1", other)).rejects.toMatchObject({ code: "archived" });
    await setHubArchived(other, false);
    await assignMentorToHub("m1", other);
    await expect(updateHub("nope", { name: "x", city: "" })).rejects.toMatchObject({ code: "notFound" });
  });

  it("take only active mentors, and show who is free", async () => {
    as("admin", "admin");
    const hub = await createHub({ name: "Rudaki", city: "" }, NOW);
    await expect(assignMentorToHub("t1", hub)).rejects.toMatchObject({ code: "notMentor" });
    await expect(assignMentorToHub("ann", hub)).rejects.toMatchObject({ code: "notMentor" });
    await assignMentorToHub("m1", hub);
    let o = await getHubsOverview();
    expect(o.hubs[0]!.mentors).toEqual([{ id: "m1", name: "M1" }]);
    expect(o.freeMentors.map((m) => m.id)).toEqual(["m2"]);
    await assignMentorToHub("m1", null);
    o = await getHubsOverview();
    expect(o.hubs[0]!.mentors).toEqual([]);
    expect(o.freeMentors.map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("compare rooms by the same measures", async () => {
    const s = await getStore();
    as("admin", "admin");
    const a = await createHub({ name: "A", city: "" }, NOW);
    const b = await createHub({ name: "B", city: "" }, NOW);
    await assignCourseToHub("c1", a);
    await assignCourseToHub("c2", b);
    // Room A: 3 students, attendance 3 of 4 counted (one late = half), one assignment due and 2 of 3 handed in, tests 50%.
    for (const [i, [st, sid]] of [["present", "ann"], ["late", "ann"], ["present", "bek"], ["absent", "bek"]].entries()) {
      await s.attendance.insert({ id: `x${i}`, sessionId: `s${i}`, courseId: "c1", studentId: sid, status: st, markedBy: "m1", markedAt: iso(NOW) } as never);
    }
    await s.assignments.insert({ id: "hw", courseId: "c1", title: "E", dueAt: iso(NOW - DAY), maxScore: 10, status: "open" });
    await s.submissions.insert({ id: "u1", assignmentId: "hw", studentId: "ann", submittedAt: iso(NOW) } as never, { id: "u2", assignmentId: "hw", studentId: "bek", submittedAt: iso(NOW) } as never);
    await s.tests.insert({ id: "t", courseId: "c1", title: "T", status: "published", questionCount: 10, questions: [] } as never);
    await s.attempts.insert({ id: "at", testId: "t", courseId: "c1", studentId: "ann", status: "finished", scored: true, total: 10, score: 5, flagged: false } as never);

    const { hubs } = await getHubsOverview(NOW);
    const ha = hubs.find((h) => h.id === a)!;
    const hb = hubs.find((h) => h.id === b)!;
    expect(ha.metrics).toEqual({ students: 3, attendanceRate: 63, homeworkRate: 67, testAvg: 50, progressRate: 33, lowAttendance: 1 }); // 2.5/4 · 2/3 · 4 of 12 lessons · bek 50%
    expect(hb.metrics).toEqual({ students: 1, attendanceRate: null, homeworkRate: null, testAvg: null, progressRate: 25, lowAttendance: 0 });
    expect(ha.groups).toEqual([{ id: "c1", title: "c1", students: 3 }]);
    expect((await getHubsOverview(NOW)).freeCourses).toEqual([]);

    // The class view shows the room the group studies in.
    as("m1", "mentor");
    expect((await getMyClass(NOW))[0]!.hub).toEqual({ id: a, name: "A" });
    as("admin", "admin");
    await assignCourseToHub("c1", null);
    expect((await getHubsOverview(NOW)).freeCourses.map((c) => c.id)).toEqual(["c1"]);
    await expect(assignCourseToHub("nope", a)).rejects.toMatchObject({ code: "notFound" });
  });

  it("reads a retaken test by the best attempt of each student", async () => {
    const s = await getStore();
    as("admin", "admin");
    const a = await createHub({ name: "A", city: "" }, NOW);
    await assignCourseToHub("c1", a);
    await s.tests.insert({ id: "t", courseId: "c1", title: "T", status: "published", questionCount: 10, questions: [] } as never);
    const tried = (id: string, student: string, no: number, score: number) => ({ id, testId: "t", courseId: "c1", studentId: student, no, status: "finished", scored: true, total: 10, score, flagged: false }) as never;
    await s.attempts.insert(tried("a1", "ann", 1, 2), tried("a2", "ann", 2, 9), tried("b1", "bek", 1, 5));
    const { hubs } = await getHubsOverview(NOW);
    expect(hubs.find((h) => h.id === a)!.metrics.testAvg).toBe(70); // (90 + 50) / 2: the failed first try of Ann does not count
  });
});
