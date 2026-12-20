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
import { getCalendarBundle } from "./calendar.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const NOW = Date.parse("2026-12-17T10:00:00Z"); // 15:00 on the 17th in Dushanbe (UTC+5)
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const TODAY = "2026-12-17";

const calls: Array<{ col: string; filter: Record<string, unknown> }> = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const store = openMemoryStore();
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(store);
  const s = await getStore();
  for (const [id, role] of [["ann", "student"], ["bek", "student"], ["t1", "teacher"], ["t2", "teacher"]] as Array<[string, Role]>) {
    await s.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: iso(NOW), hue: 0 } as never);
  }
  const course = (id: string, instructorId: string) => s.courses.insert({ id, title: `Course ${id}`, instructorId, status: "published", studentsCount: 0, lessonsCount: 4, modules: [], minutes: 0, price: 0 } as never);
  await course("c1", "t1");
  await course("c2", "t1");
  await course("c3", "t2");
  await s.enrollments.insert({ id: "e1", courseId: "c1", studentId: "ann", lessonsDone: 0, enrolledAt: iso(NOW - DAY) }, { id: "e2", courseId: "c2", studentId: "ann", lessonsDone: 0, enrolledAt: iso(NOW - DAY) }, { id: "e3", courseId: "c3", studentId: "bek", lessonsDone: 0, enrolledAt: iso(NOW - DAY) });

  const session = (id: string, courseId: string, startsAt: number, status = "scheduled") => s.sessions.insert({ id, courseId, title: id, startsAt: iso(startsAt), durationMin: 60, room: "r", status } as never);
  await session("today-class", "c1", NOW + 3_600_000);
  await session("tomorrow-class", "c2", NOW + DAY);
  await session("cancelled", "c1", NOW + 2 * 3_600_000, "cancelled");
  await session("other-teacher", "c3", NOW + 3_600_000);
  await session("last-year", "c1", NOW - 365 * DAY);
  await session("far-ahead", "c1", NOW + 200 * DAY);
  // Right at the edge of the 17th and the 18th in Dushanbe: 18:59 UTC is 23:59, 19:00 UTC is 00:00.
  await session("last-minute-17", "c1", Date.parse("2026-12-17T18:59:00Z"));
  await session("first-minute-18", "c1", Date.parse("2026-12-17T19:00:00Z"));

  const work = (id: string, courseId: string, dueAt: number, status = "open") => s.assignments.insert({ id, courseId, title: id, dueAt: iso(dueAt), maxScore: 10, status } as never);
  await work("a-open", "c1", NOW + 2 * DAY);
  await work("a-handed", "c1", NOW + 3 * DAY);
  await work("a-redo", "c2", NOW + 4 * DAY);
  await work("a-late", "c1", NOW - DAY);
  await work("a-closed", "c2", NOW + 5 * DAY, "closed");
  await s.submissions.insert({ id: "s1", assignmentId: "a-handed", studentId: "ann", submittedAt: iso(NOW), state: "submitted" } as never, { id: "s2", assignmentId: "a-redo", studentId: "ann", submittedAt: iso(NOW), state: "returned", feedback: "again" } as never);
  await s.lessonLog.insert({ id: "ll1", studentId: "ann", courseId: "c1", lessonId: "l1", title: "Finished lesson", at: iso(NOW - 2 * 3_600_000), durationMin: 30, expireAt: new Date(NOW + DAY) } as never);

  calls.length = 0;
  for (const col of ["sessions", "assignments"] as const) {
    const c = s[col] as unknown as { find: (f: Record<string, unknown>, ...r: unknown[]) => unknown };
    const orig = c.find.bind(c);
    c.find = (f, ...r) => {
      calls.push({ col, filter: f });
      return orig(f, ...r);
    };
  }
});
afterEach(() => vi.useRealTimers());

const week = { fromKey: "2026-12-14", toKey: "2026-12-20" };
const ids = (list: Array<{ id: string }>) => list.map((e) => e.id);

describe("the calendar's data", () => {
  it("asks the database for the period only, in one read when the period is near today", async () => {
    as("ann", "student");
    const bundle = await getCalendarBundle(week);
    expect(calls.filter((c) => c.col === "sessions")).toHaveLength(1);
    expect(calls.filter((c) => c.col === "assignments")).toHaveLength(1);
    expect(calls[0]!.filter).toMatchObject({ startsAt: { $gte: expect.any(String), $lt: expect.any(String) } });
    expect(ids(bundle.events)).not.toContain("last-year"); // never even read, not just hidden
    expect(ids(bundle.events)).not.toContain("far-ahead");
  });

  it("puts an event on its day in the app's time zone, to the minute", async () => {
    as("ann", "student");
    const on17 = await getCalendarBundle({ fromKey: TODAY, toKey: TODAY });
    const on18 = await getCalendarBundle({ fromKey: "2026-12-18", toKey: "2026-12-18" });
    expect(ids(on17.events)).toContain("last-minute-17");
    expect(ids(on17.events)).not.toContain("first-minute-18");
    expect(ids(on18.events)).toContain("first-minute-18");
    expect(ids(on18.events)).not.toContain("last-minute-17");
  });

  it("shows a student their classes, deadlines with the state of their own work, and the lessons they finished; not cancelled classes or other people's", async () => {
    as("ann", "student");
    const { events } = await getCalendarBundle({ fromKey: "2026-12-14", toKey: "2026-12-31" });
    expect(ids(events).sort()).toEqual(["a-closed", "a-handed", "a-late", "a-open", "a-redo", "ll1", "last-minute-17", "first-minute-18", "today-class", "tomorrow-class"].sort());
    const work = Object.fromEntries(events.filter((e) => e.kind === "assignment").map((e) => [e.id, [e.work, e.submitted]]));
    expect(work).toEqual({ "a-open": ["assigned", false], "a-handed": ["submitted", true], "a-redo": ["returned", false], "a-late": ["missing", false], "a-closed": ["assigned", false] }); // closed, deadline still ahead: not "missing" yet
    expect(events.find((e) => e.kind === "lesson")).toMatchObject({ id: "ll1", title: "Finished lesson", courseTitle: "Course c1" });
  });

  it("lists what is next: no finished lessons, nothing handed in, nothing closed, nothing long over, soonest first", async () => {
    as("ann", "student");
    const { upcoming } = await getCalendarBundle(week);
    expect(ids(upcoming)).toEqual(["today-class", "last-minute-17", "first-minute-18", "tomorrow-class", "a-open", "a-redo"]); // limit of 6 reached
    const all = await getCalendarBundle({ ...week, upcomingLimit: 50 });
    expect(ids(all.upcoming)).not.toEqual(expect.arrayContaining(["a-handed", "a-closed", "ll1", "cancelled", "a-late"]));
  });

  it("gives the same period whether or not the 'upcoming' list is read with it, near today or far away", async () => {
    as("ann", "student");
    for (const range of [week, { fromKey: "2026-11-30", toKey: "2027-01-10" }, { fromKey: "2025-12-14", toKey: "2025-12-20" }]) {
      const together = await getCalendarBundle(range);
      const alone = await getCalendarBundle({ ...range, upcomingLimit: 0 });
      expect(together.events, JSON.stringify(range)).toEqual(alone.events);
    }
    // Far from today it is two small reads; the "upcoming" list is the same as near today.
    const far = await getCalendarBundle({ fromKey: "2025-12-14", toKey: "2025-12-20" });
    expect(ids(far.events)).toEqual(["last-year"]); // a year ago, Ann had that one class
    expect(ids(far.upcoming)).toEqual(ids((await getCalendarBundle(week)).upcoming));
  });

  it("narrows both lists to one course, and ignores a course the viewer does not have", async () => {
    as("ann", "student");
    const one = await getCalendarBundle({ ...week, courseId: "c2" });
    expect(new Set([...one.events, ...one.upcoming].map((e) => e.courseId))).toEqual(new Set(["c2"]));
    expect(one.courses.map((c) => c.id)).toEqual(["c1", "c2"]); // the filter keeps offering all of Ann's courses
    const stranger = await getCalendarBundle({ ...week, courseId: "c3" });
    expect(ids(stranger.events)).toEqual(ids((await getCalendarBundle(week)).events)); // c3 is Bek's: no filter, and nothing of it shown
    expect(stranger.events.some((e) => e.courseId === "c3")).toBe(false);
  });

  it("gives a teacher the classes and deadlines of their own courses only", async () => {
    as("t1", "teacher");
    const { events, courses } = await getCalendarBundle(week);
    expect(ids(events)).toContain("today-class");
    expect(ids(events)).not.toContain("other-teacher");
    expect(events.some((e) => e.kind === "lesson")).toBe(false);
    expect(events.every((e) => e.work === undefined)).toBe(true);
    expect(courses.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("is closed to people without a calendar", async () => {
    as("x", "mentor");
    await expect(getCalendarBundle(week)).rejects.toMatchObject({ name: "ForbiddenError" });
  });
});
