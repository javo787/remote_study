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
import { listBroadcasts } from "./broadcast.dal";
import { listCourseRoster, getStudentCourse } from "./courses.dal";
import { notifyUsers } from "@/server/notify";
import * as dal from "./attendance.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const T0 = new Date("2026-12-14T10:00:00.000Z");
const clock = (minutesFromStart: number) => vi.setSystemTime(new Date(T0.getTime() + minutesFromStart * 60_000));
const HOUR = 60;

async function addSession(id = "s1", over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id, courseId: "c1", title: `Lesson ${id}`, startsAt: T0.toISOString(), durationMin: 60, room: "In the app", status: "scheduled", ...over } as never);
}
const count = async () => (await (await getStore()).attendance.find({})).length;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  clock(0);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 0, modules: [], lessonsCount: 0, minutes: 0, price: 0 } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "other", status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["teacher", "teacher"], ["other", "teacher"], ["mentor", "mentor"], ["mentor2", "mentor"], ["admin", "admin"], ["anna", "student"], ["bek", "student"], ["carl", "student"], ["dana", "student"]] as const) {
    await store.users.insert({ id, name: id[0]!.toUpperCase() + id.slice(1), email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
  }
  for (const studentId of ["carl", "anna", "bek"]) await store.enrollments.insert({ id: `e_${studentId}`, courseId: "c1", studentId, lessonsDone: 0, enrolledAt: new Date().toISOString() });
  await store.enrollments.insert({ id: "e_dana", courseId: "c2", studentId: "dana", lessonsDone: 0, enrolledAt: new Date().toISOString() });
  await addSession();
});
afterEach(() => vi.useRealTimers());

describe("marking attendance", () => {
  it("shows the class by name, and the mentor marks it from 15 minutes before the lesson", async () => {
    as("mentor", "mentor");
    clock(-16);
    expect((await dal.getAttendanceSheet("s1")).locked).toBe("tooEarly");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }])).rejects.toMatchObject({ code: "tooEarly" });
    clock(-15);
    const sheet = await dal.getAttendanceSheet("s1");
    expect(sheet.locked).toBeNull();
    expect(sheet.students.map((s) => s.name)).toEqual(["Anna", "Bek", "Carl"]);
    expect(sheet.students.every((s) => s.status === undefined)).toBe(true);

    await dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }, { studentId: "bek", status: "absent" }, { studentId: "carl", status: "present" }]);
    const after = await dal.getAttendanceSheet("s1");
    expect(after.students.map((s) => s.status)).toEqual(["present", "absent", "present"]);
    expect(after.markedAt).toBeDefined();
  });

  it("writes only what changed, and a repeated save changes nothing", async () => {
    as("mentor", "mentor");
    const all = [{ studentId: "anna", status: "present" as const }, { studentId: "bek", status: "present" as const }, { studentId: "carl", status: "absent" as const }];
    expect((await dal.saveAttendance("s1", all)).saved).toBe(3);
    expect((await dal.saveAttendance("s1", all)).saved).toBe(0); // a retry after a dropped connection
    expect((await dal.saveAttendance("s1", [{ studentId: "bek", status: "absent" }])).saved).toBe(1);
    expect(await count()).toBe(3);
    const { attendance } = await getStore();
    expect(await attendance.findOne({ sessionId: "s1", studentId: "bek" })).toMatchObject({ status: "absent", markedBy: "mentor" });
    expect(await attendance.findOne({ sessionId: "s1", studentId: "anna" })).toMatchObject({ status: "present" });
  });

  it("tells a student once when they are newly marked absent, and nobody who is present", async () => {
    as("mentor", "mentor");
    const notify = vi.mocked(notifyUsers);
    notify.mockClear();
    const marks = [{ studentId: "anna", status: "present" as const }, { studentId: "carl", status: "absent" as const }];
    await dal.saveAttendance("s1", marks);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(["carl"], { kind: "attendance-absent", params: { course: "ММТ", title: "Lesson s1" }, url: "/dashboard/courses/c1" });

    notify.mockClear();
    await dal.saveAttendance("s1", marks); // a retry changes nothing, so it says nothing
    expect(notify).not.toHaveBeenCalled();
  });

  it("stays consistent when two people save the same lesson at once", async () => {
    as("mentor", "mentor");
    const marks = ["anna", "bek", "carl"].map((studentId) => ({ studentId, status: "present" as const }));
    await expect(Promise.all([dal.saveAttendance("s1", marks), dal.saveAttendance("s1", marks)])).resolves.toHaveLength(2);
    expect(await count()).toBe(3);
  });

  it("keeps the register of a mentor's own class and nobody else's", async () => {
    for (const [id, role] of [["anna", "student"], ["mentor2", "mentor"], ["other", "teacher"]] as const) {
      as(id, role);
      await expect(dal.getAttendanceSheet("s1")).rejects.toThrow();
      await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }])).rejects.toThrow();
    }
    as("teacher", "teacher");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }])).resolves.toMatchObject({ saved: 1 });
    as("admin", "admin");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "absent" }])).resolves.toMatchObject({ saved: 1 });
    expect(await count()).toBe(1);
  });

  it("accepts only students who are on this course, and nothing at all otherwise", async () => {
    as("mentor", "mentor");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }, { studentId: "dana", status: "present" }])).rejects.toMatchObject({ code: "notEnrolled" });
    await expect(dal.saveAttendance("s1", [{ studentId: "ghost", status: "present" }])).rejects.toMatchObject({ code: "notEnrolled" });
    await expect(dal.saveAttendance("s1", Array.from({ length: 201 }, (_, i) => ({ studentId: `x${i}`, status: "present" as const })))).rejects.toMatchObject({ code: "tooMany" });
    expect(await count()).toBe(0);
  });

  it("lets a mentor correct for 24 hours after the lesson, the teacher always, and nobody on a cancelled lesson", async () => {
    as("mentor", "mentor");
    await dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }]);
    clock(HOUR + 24 * HOUR);
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "absent" }])).resolves.toMatchObject({ saved: 1 });
    clock(HOUR + 24 * HOUR + 1);
    expect((await dal.getAttendanceSheet("s1")).locked).toBe("closed");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }])).rejects.toMatchObject({ code: "closed" });
    as("teacher", "teacher");
    await expect(dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }])).resolves.toMatchObject({ saved: 1 });

    await addSession("s2", { status: "cancelled" });
    await expect(dal.saveAttendance("s2", [{ studentId: "anna", status: "present" }])).rejects.toMatchObject({ code: "cancelled" });
  });
});

describe("who sees the register", () => {
  it("counts it for the mentor's list, the teacher's roster and the student's own course page", async () => {
    await addSession("s2", { startsAt: new Date(T0.getTime() + 2 * 24 * 3_600_000).toISOString() });
    as("mentor", "mentor");
    await dal.saveAttendance("s1", [{ studentId: "anna", status: "present" }, { studentId: "bek", status: "absent" }]);
    expect((await listBroadcasts()).map((b) => [b.id, b.attendance])).toEqual([["s1", { marked: 2, present: 1, total: 3 }], ["s2", { marked: 0, present: 0, total: 3 }]]);

    // A second lesson, in the past of the first one, so the student's list has two lines in order.
    const { sessions } = await getStore();
    await sessions.update({ id: "s2" }, { $set: { startsAt: new Date(T0.getTime() + 3 * 3_600_000).toISOString() } });
    clock(3 * HOUR);
    await dal.saveAttendance("s2", [{ studentId: "anna", status: "absent" }]);

    as("teacher", "teacher");
    const roster = await listCourseRoster("c1");
    const of = (name: string) => roster.find((r) => r.student.name === name)?.attendance;
    expect(of("Anna")).toEqual({ present: 1, marked: 2 });
    expect(of("Bek")).toEqual({ present: 0, marked: 1 });
    expect(of("Carl")).toEqual({ present: 0, marked: 0 });

    as("anna", "student");
    const mine = (await getStudentCourse("c1")).attendance;
    expect(mine).toMatchObject({ present: 1, marked: 2, rate: 50 });
    expect(mine.recent.map((r) => [r.sessionId, r.status])).toEqual([["s2", "absent"], ["s1", "present"]]);
    as("carl", "student");
    expect((await getStudentCourse("c1")).attendance).toMatchObject({ marked: 0, rate: 0, recent: [] });
  });
});
