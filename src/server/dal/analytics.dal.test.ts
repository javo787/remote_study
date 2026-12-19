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

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { pickNextLessons } from "@/lib/next-lessons";
import { getTeacherOverview } from "./analytics.dal";

const NOW = new Date("2026-12-19T10:00:00.000Z");
const at = (minutesFromNow: number) => new Date(NOW.getTime() + minutesFromNow * 60_000).toISOString();

async function addSession(id: string, minutesFromNow: number, over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id, courseId: "c1", title: id, startsAt: at(minutesFromNow), durationMin: 60, room: "In the app", status: "scheduled", ...over } as never);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", status: "published", studentsCount: 0, categoryId: "x", hue: 10, createdAt: at(-1000) } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "other", status: "published", studentsCount: 0, categoryId: "x", hue: 20, createdAt: at(-1000) } as never);
  for (const [id, role] of [["teacher", "teacher"], ["other", "teacher"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: at(-5000), hue: 0 });
  }
  current = { id: "teacher", role: "teacher", name: "teacher", email: "teacher@x.test", hue: 0 };
});
afterEach(() => vi.useRealTimers());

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
