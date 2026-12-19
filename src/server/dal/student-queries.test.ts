import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A budget for how often a student page asks the database. The home page builds "Today", the numbers and the course
 * cards side by side; before they shared their reads it made about 19 calls, several of them the same query. These
 * limits keep it from creeping back up. React's request cache only works while a page is being rendered, so the test
 * stands one in: every `cache()` function remembers its answers until `newRequest()`.
 */
const scopes: Array<Map<string, unknown>> = [];
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <A extends unknown[], R>(fn: (...a: A) => R) => {
      const memo = new Map<string, unknown>();
      scopes.push(memo);
      return (...a: A): R => {
        const key = JSON.stringify(a);
        if (!memo.has(key)) memo.set(key, fn(...a));
        return memo.get(key) as R;
      };
    },
  };
});
const newRequest = () => scopes.forEach((m) => m.clear());

let current: { id: string; role: "student"; name: string; email: string; hue: number };
vi.mock("@/server/auth", () => ({
  getCurrentUser: async () => current,
  verifySession: async () => current,
  assertPermission: async (p: string) => {
    const { can } = await import("@/lib/rbac");
    if (!can("student", p as never)) throw new Error("forbidden " + p);
    return current;
  },
}));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { seedIfEmpty } from "@/server/db/seed-store";

const counts: Record<string, number> = {};
const total = () => Object.values(counts).reduce((a, b) => a + b, 0);
const reset = () => Object.keys(counts).forEach((k) => delete counts[k]);

beforeEach(async () => {
  const store = openMemoryStore();
  await seedIfEmpty(store);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(store);
  const s = await getStore();
  const enr = await s.enrollments.find({});
  const by = new Map<string, number>();
  for (const e of enr) by.set(e.studentId, (by.get(e.studentId) ?? 0) + 1);
  const busiest = [...by].sort((a, b) => b[1] - a[1])[0]![0];
  const u = (await s.users.findOne({ id: busiest }))!;
  current = { id: u.id, role: "student", name: u.name, email: u.email, hue: u.hue ?? 0 };
  for (const [name, col] of Object.entries(s as unknown as Record<string, Record<string, unknown>>)) {
    for (const m of ["find", "findOne", "count"]) {
      const orig = col?.[m] as ((...a: unknown[]) => unknown) | undefined;
      if (typeof orig !== "function") continue;
      col[m] = (...a: unknown[]) => {
        counts[`${name}.${m}`] = (counts[`${name}.${m}`] ?? 0) + 1;
        return orig.apply(col, a);
      };
    }
  }
  newRequest();
  reset();
});

describe("how often student pages ask the database", () => {
  it("reads the home page's shared data once, however many blocks use it", async () => {
    const { hasCourse } = await import("./tests.dal");
    const { getStudentToday } = await import("./today.dal");
    const { getStudentOverview } = await import("./analytics.dal");
    await Promise.all([hasCourse(), getStudentToday(), getStudentOverview()]);
    expect(counts["enrollments.find"]).toBe(1);
    expect(counts["lessonLog.find"]).toBe(1);
    expect(counts["courses.find"] ?? 0).toBeLessThanOrEqual(2); // the course documents, and the course titles of the test list
    console.log("home page store calls:", total(), JSON.stringify(counts));
    expect(total()).toBeLessThanOrEqual(13); // was 19
  });

  it("opens a course with direct reads, not by loading all of the student's courses", async () => {
    const s = await getStore();
    const courseId = (await s.enrollments.findOne({ studentId: current.id }))!.courseId;
    reset();
    const { getStudentCourse } = await import("./courses.dal");
    await getStudentCourse(courseId);
    // One course: two direct reads of that course, never the student's whole list of courses and enrolments.
    expect(counts["enrollments.findOne"]).toBe(1);
    expect(counts["courses.findOne"]).toBe(1);
    expect(counts["courses.find"] ?? 0).toBe(0);
    expect(counts["enrollments.find"] ?? 0).toBe(0);
    expect(total()).toBeLessThanOrEqual(8);
  });

  it("answers a second request from fresh data, not from the first one", async () => {
    const { hasCourse } = await import("./tests.dal");
    const s = await getStore();
    expect(await hasCourse()).toBe(true);
    await s.enrollments.update({ studentId: current.id }, { $set: { studentId: "somebody-else" } }, { many: true });
    expect(await hasCourse()).toBe(true); // same request: the earlier answer is reused
    newRequest();
    expect(await hasCourse()).toBe(false); // next request: read again
  });

  it("draws the sidebar chart from one indexed read, with the same numbers as the overview", async () => {
    const { getLearningTrend, getStudentOverview } = await import("./analytics.dal");
    const s = await getStore();
    // Give the student a few lessons in the last days so the numbers are not all zero.
    const day = 86_400_000;
    for (const [i, ago] of [0, 0, 1, 3, 6, 6, 20].entries()) {
      await s.lessonLog.insert({ id: `perf-ll-${i}`, studentId: current.id, courseId: "perf-course", lessonId: `perf-l${i}`, title: "x", at: new Date(Date.now() - ago * day - 60_000).toISOString(), durationMin: 10, expireAt: new Date(Date.now() + day) } as never);
    }
    newRequest();
    reset();
    const trend = await getLearningTrend();
    expect(total()).toBe(1);
    expect(counts["lessonLog.find"]).toBe(1);
    expect(trend).toHaveLength(7);
    expect(trend.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(6); // the 20-day-old lesson is outside the week
    newRequest();
    expect((await getStudentOverview()).trend).toEqual(trend);
  });
});
