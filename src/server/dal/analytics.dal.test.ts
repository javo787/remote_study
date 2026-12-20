import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import { invalidate } from "@/server/cache";
import { getStore } from "@/server/db";
import { dropScratchDatabase, emptyStore } from "@/server/db/test-store";
import { pickNextLessons } from "@/lib/next-lessons";
import { getTeacherOverview } from "./analytics.dal";
import { ENROLLMENT_TOTALS_CACHE } from "./enrollment-stats";

const NOW = new Date("2026-12-19T10:00:00.000Z");
const at = (minutesFromNow: number) => new Date(NOW.getTime() + minutesFromNow * 60_000).toISOString();

async function addSession(id: string, minutesFromNow: number, over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id, courseId: "c1", title: id, startsAt: at(minutesFromNow), durationMin: 60, room: "In the app", status: "scheduled", ...over } as never);
}

beforeEach(async () => {
  await invalidate(ENROLLMENT_TOTALS_CACHE);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(await emptyStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", status: "published", studentsCount: 0, categoryId: "x", hue: 10, createdAt: at(-1000) } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "other", status: "published", studentsCount: 0, categoryId: "x", hue: 20, createdAt: at(-1000) } as never);
  for (const [id, role] of [["teacher", "teacher"], ["other", "teacher"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: at(-5000), hue: 0 });
  }
  current = { id: "teacher", role: "teacher", name: "teacher", email: "teacher@x.test", hue: 0 };
});
afterEach(() => vi.useRealTimers());
afterAll(dropScratchDatabase);

describe("pickNextLessons", () => {
  const row = (startsAt: string, status = "scheduled", durationMin = 60) => ({ startsAt, status, durationMin });

  it("keeps a lesson until an hour after it should have ended, earliest first, at most three", () => {
    const rows = [row(at(300)), row(at(-119)), row(at(10)), row(at(-121)), row(at(20)), row(at(30))];
    expect(pickNextLessons(rows, NOW.getTime()).map((r) => r.startsAt)).toEqual([at(-119), at(10), at(20)]);
  });

  it("drops cancelled lessons", () => {
    expect(pickNextLessons([row(at(10), "cancelled"), row(at(20))], NOW.getTime())).toEqual([row(at(20))]);
  });
});

describe("teacher start page data", () => {
  it("returns the coming lessons of this teacher only, with the link only where there is one", async () => {
    await addSession("later", 180, { meetingUrl: "https://meet.google.com/abc-defg-hij" });
    await addSession("soon", 15);
    await addSession("running", -30, { status: "live" });
    await addSession("not-mine", 5, { courseId: "c2" });
    const d = await getTeacherOverview();
    expect(d.next.map((s) => s.id)).toEqual(["running", "soon", "later"]);
    expect(d.next[2]).toMatchObject({ courseTitle: "ММТ", meetingUrl: "https://meet.google.com/abc-defg-hij" });
    expect(d.next[1]).not.toHaveProperty("meetingUrl");
  });

  it("shows cancelled and long-gone lessons nowhere, and lists only scheduled or live ones as upcoming", async () => {
    await addSession("cancelled", 10, { status: "cancelled" });
    await addSession("ended", -50, { status: "ended" });
    await addSession("ancient", -60 * 24 * 300);
    await addSession("soon", 20);
    const d = await getTeacherOverview();
    expect(d.next.map((s) => s.id)).toEqual(["ended", "soon"]);
    expect(d.upcoming.map((s) => s.id)).toEqual(["soon"]);
  });

  it("reads a bounded window of lessons, not the whole history", async () => {
    for (let i = 0; i < 60; i++) await addSession(`old-${i}`, -60 * 24 * (10 + i));
    for (let i = 0; i < 40; i++) await addSession(`new-${i}`, 30 + i);
    const { sessions } = await getStore();
    const find = vi.spyOn(sessions, "find");
    const d = await getTeacherOverview();
    expect(d.next.map((s) => s.id)).toEqual(["new-0", "new-1", "new-2"]);
    const call = find.mock.calls.find(([filter]) => filter && "startsAt" in (filter as object));
    expect(call?.[1]).toMatchObject({ limit: 24, sort: { startsAt: 1 } });
  });

  it("gives a teacher with no courses an empty page instead of failing", async () => {
    current = { id: "nobody", role: "teacher", name: "nobody", email: "n@x.test", hue: 0 };
    const d = await getTeacherOverview();
    expect(d.next).toEqual([]);
    expect(d.kpi).toEqual({ courses: 0, students: 0, enrolments: 0 });
  });
});

const DAY = 24 * 60;

async function enrol(id: string, courseId: string, studentId: string, minutesFromNow: number) {
  const { enrollments, users } = await getStore();
  if (!(await users.findOne({ id: studentId }))) {
    await users.insert({ id: studentId, name: studentId, email: `${studentId}@x.test`, role: "student", verified: true, status: "active", joinedAt: at(-5000), hue: 0 });
  }
  await enrollments.insert({ id, courseId, studentId, lessonsDone: 0, enrolledAt: at(minutesFromNow) });
}

describe("enrolment figures on the start page", () => {
  beforeEach(async () => {
    const { courses } = await getStore();
    await courses.insert({ id: "c3", title: "IELTS", instructorId: "teacher", status: "published", studentsCount: 0, categoryId: "x", hue: 30, createdAt: at(-1000) } as never);
  });

  it("counts every enrolment, each student once, and per course — and leaves other teachers' courses out", async () => {
    await enrol("e1", "c1", "s1", -40 * DAY);
    await enrol("e2", "c1", "s2", -2 * DAY);
    await enrol("e3", "c3", "s1", -1 * DAY);
    await enrol("e4", "c2", "s3", -1 * DAY);
    const d = await getTeacherOverview();
    expect(d.kpi).toEqual({ courses: 2, students: 2, enrolments: 3 });
    expect(d.top.map((c) => [c.id, c.count])).toEqual([["c1", 2], ["c3", 1]]);
    expect(d.categories).toEqual([{ name: "Other", count: 3 }]);
  });

  it("charts the last 14 days and compares this week with the one before, while old enrolments still count in the totals", async () => {
    await enrol("e1", "c1", "s1", -20 * DAY);
    await enrol("e2", "c1", "s2", -9 * DAY);
    await enrol("e3", "c1", "s3", -1 * DAY + 5);
    await enrol("e4", "c3", "s4", -1 * DAY + 10);
    const d = await getTeacherOverview();
    expect(d.kpi.enrolments).toBe(4);
    expect(d.activity.values).toHaveLength(14);
    expect(d.activity.values.reduce((a, b) => a + b, 0)).toBe(3);
    expect(d.delta.enrolments).toEqual({ current: 2, previous: 1, pct: 100 });
    expect(d.delta.students).toEqual(d.delta.enrolments);
  });

  it("lists the five newest students, newest first", async () => {
    for (let i = 1; i <= 7; i++) await enrol(`e${i}`, "c1", `s${i}`, -i * 60);
    const d = await getTeacherOverview();
    expect(d.recent.map((r) => r.student.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    expect(d.recent[0]).toMatchObject({ courseTitle: "ММТ", at: at(-60) });
  });

  it("reuses the heavy counts for a minute, while who joined just now and the chart stay current", async () => {
    await enrol("e1", "c1", "s1", -3 * DAY);
    expect((await getTeacherOverview()).kpi).toMatchObject({ students: 1, enrolments: 1 });

    await enrol("e2", "c1", "s2", -1);
    const soon = await getTeacherOverview();
    expect(soon.kpi).toMatchObject({ students: 1, enrolments: 1 }); // the counts are up to a minute old…
    expect(soon.recent.map((r) => r.student.id)).toEqual(["s2", "s1"]); // …but the list a teacher watches is not
    expect(soon.activity.values.reduce((a, b) => a + b, 0)).toBe(2);

    vi.setSystemTime(new Date(NOW.getTime() + 61_000));
    expect((await getTeacherOverview()).kpi).toMatchObject({ students: 2, enrolments: 2 });
  });

  it("never hands one teacher the counts of another", async () => {
    await enrol("e1", "c1", "s1", -DAY);
    await enrol("e2", "c2", "s2", -DAY);
    await enrol("e3", "c2", "s3", -DAY);
    expect((await getTeacherOverview()).kpi.enrolments).toBe(1);
    current = { id: "other", role: "teacher", name: "other", email: "other@x.test", hue: 0 };
    expect((await getTeacherOverview()).kpi.enrolments).toBe(2);
  });

  it("does not read the enrolments one by one", async () => {
    for (let i = 0; i < 300; i++) await enrol(`old${i}`, "c1", `o${i}`, -(30 + (i % 150)) * DAY);
    await enrol("new1", "c1", "n1", -60);
    await enrol("new2", "c3", "n2", -30);
    const { enrollments } = await getStore();
    const find = vi.spyOn(enrollments, "find");
    const aggregate = vi.spyOn(enrollments, "aggregate");
    const d = await getTeacherOverview();
    expect(d.kpi).toMatchObject({ students: 302, enrolments: 302 });
    const read = (await Promise.all(find.mock.results.map((r) => r.value as Promise<unknown[]>))).reduce((n, rows) => n + rows.length, 0);
    expect(read).toBeLessThanOrEqual(2 + 5); // the two recent ones for the chart, the newest five for the list
    expect(aggregate).toHaveBeenCalledTimes(2);
  });
});
