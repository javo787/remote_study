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
import { createSession, listTeacherSessions, setSessionMeetingUrl } from "./calendar.dal";
import * as dal from "./broadcast.dal";
import { getStudentCourse } from "./courses.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const MEET = "https://meet.google.com/abc-defg-hij";
const T0 = new Date("2026-12-14T10:00:00.000Z");

/** The session starts at 10:00; `at` moves the clock relative to that. */
const clock = (minutesFromStart: number) => vi.setSystemTime(new Date(T0.getTime() + minutesFromStart * 60_000));

async function addSession(over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id: "s1", courseId: "c1", title: "Lesson", startsAt: T0.toISOString(), durationMin: 60, room: "In the app", status: "scheduled", meetingUrl: MEET, ...over } as never);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  clock(-120);
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 0 } as never);
  await store.courses.insert({ id: "c2", title: "English", instructorId: "other", status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["teacher", "teacher"], ["other", "teacher"], ["mentor", "mentor"], ["mentor2", "mentor"], ["student", "student"], ["admin", "admin"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 });
  }
});
afterEach(() => vi.useRealTimers());

describe("starting a broadcast", () => {
  it("lets the mentor of the class start it from 15 minutes before, and remembers who did", async () => {
    await addSession();
    as("mentor", "mentor");
    clock(-16);
    await expect(dal.startBroadcast("s1")).rejects.toMatchObject({ code: "tooEarly" });
    clock(-15);
    expect(await dal.startBroadcast("s1")).toEqual({ url: MEET });
    const { sessions } = await getStore();
    expect(await sessions.findOne({ id: "s1" })).toMatchObject({ status: "live", startedBy: "mentor", startedAt: new Date(T0.getTime() - 15 * 60_000).toISOString() });

    // Coming back to the tab later changes nothing about who started it.
    as("teacher", "teacher");
    clock(10);
    await dal.startBroadcast("s1");
    expect(await sessions.findOne({ id: "s1" })).toMatchObject({ startedBy: "mentor" });
  });

  it("closes an hour after the lesson should have ended, for a mentor only", async () => {
    await addSession();
    as("mentor", "mentor");
    clock(120);
    await expect(dal.startBroadcast("s1")).resolves.toEqual({ url: MEET });
    clock(121);
    await expect(dal.startBroadcast("s1")).rejects.toMatchObject({ code: "tooLate" });
    as("teacher", "teacher");
    await expect(dal.startBroadcast("s1")).resolves.toEqual({ url: MEET });
  });

  it("keeps out students, mentors of other classes, and other teachers", async () => {
    await addSession();
    clock(0);
    as("student", "student");
    await expect(dal.startBroadcast("s1")).rejects.toThrow("access");
    as("mentor2", "mentor");
    await expect(dal.startBroadcast("s1")).rejects.toThrow("access");
    as("other", "teacher");
    await expect(dal.startBroadcast("s1")).rejects.toThrow("access");
    as("admin", "admin");
    await expect(dal.startBroadcast("s1")).resolves.toEqual({ url: MEET });
  });

  it("refuses a lesson with no link, a cancelled one, and an unknown one", async () => {
    await addSession({ meetingUrl: undefined });
    await addSession({ id: "s2", status: "cancelled" });
    as("mentor", "mentor");
    clock(0);
    await expect(dal.startBroadcast("s1")).rejects.toMatchObject({ code: "noLink" });
    await expect(dal.startBroadcast("s2")).rejects.toMatchObject({ code: "cancelled" });
    await expect(dal.startBroadcast("nope")).rejects.toThrow("Not found");
  });

  it("does not hand out a stored address that is not a Meet or Zoom link", async () => {
    await addSession({ meetingUrl: "https://evil.example/j/12345678" });
    as("mentor", "mentor");
    clock(0);
    await expect(dal.startBroadcast("s1")).rejects.toMatchObject({ code: "noLink" });
  });
});

describe("what students see once a lesson has been started", () => {
  it("keeps the lesson on the course page while it is live", async () => {
    const store = await getStore();
    await store.courses.update({ id: "c1" }, { $set: { modules: [], lessonsCount: 0, minutes: 0, price: 0 } });
    await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "student", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    await addSession();
    as("student", "student");
    expect((await getStudentCourse("c1")).sessions).toMatchObject([{ id: "s1", status: "scheduled" }]);
    clock(-10);
    as("mentor", "mentor");
    await dal.startBroadcast("s1");
    as("student", "student");
    expect((await getStudentCourse("c1")).sessions).toMatchObject([{ id: "s1", status: "live" }]);
  });
});

describe("the mentor's list", () => {
  it("shows only the mentor's own classes, never an address", async () => {
    await addSession();
    await addSession({ id: "s2", courseId: "c2" });
    await addSession({ id: "s3", startsAt: new Date(T0.getTime() + 30 * 86_400_000).toISOString() });
    as("mentor", "mentor");
    clock(-60);
    const rows = await dal.listBroadcasts();
    expect(rows.map((r) => r.id)).toEqual(["s1"]);
    expect(rows[0]).toMatchObject({ provider: "meet", courseTitle: "ММТ" });
    expect(JSON.stringify(rows)).not.toContain("meet.google.com");
    as("student", "student");
    await expect(dal.listBroadcasts()).rejects.toThrow("access");
  });
});

describe("teacher: links and mentors", () => {
  it("accepts only Meet and Zoom links, and lets the owner change or remove one", async () => {
    as("teacher", "teacher");
    await expect(createSession({ courseId: "c1", title: "Bad", startsAt: T0.toISOString(), durationMin: 60, meetingUrl: "http://meet.google.com/abc-defg-hij" })).rejects.toMatchObject({ code: "invalidLink" });
    await createSession({ courseId: "c1", title: "Good", startsAt: T0.toISOString(), durationMin: 60, meetingUrl: "https://zoom.us/j/81234567890?pwd=abc" });
    const [made] = await listTeacherSessions();
    expect(made).toMatchObject({ meetingUrl: "https://zoom.us/j/81234567890?pwd=abc" });
    await setSessionMeetingUrl(made!.id, MEET);
    await expect(setSessionMeetingUrl(made!.id, "https://example.com/x")).rejects.toMatchObject({ code: "invalidLink" });
    await setSessionMeetingUrl(made!.id, null);
    expect((await listTeacherSessions())[0]).not.toHaveProperty("meetingUrl", expect.any(String));
    as("other", "teacher");
    await expect(setSessionMeetingUrl(made!.id, MEET)).rejects.toThrow("access");
  });

  it("adds only active mentors, found by email, and only for the teacher's own course", async () => {
    as("teacher", "teacher");
    await expect(dal.assignMentor("c1", "student@x.test")).rejects.toMatchObject({ code: "mentorNotFound" });
    await expect(dal.assignMentor("c1", "nobody@x.test")).rejects.toMatchObject({ code: "mentorNotFound" });
    await dal.assignMentor("c1", " Mentor2@X.test ");
    expect((await dal.listCourseMentors("c1")).map((m) => m.id).sort()).toEqual(["mentor", "mentor2"]);
    await dal.removeMentor("c1", "mentor");
    expect((await dal.listCourseMentors("c1")).map((m) => m.id)).toEqual(["mentor2"]);
    as("other", "teacher");
    await expect(dal.assignMentor("c1", "mentor@x.test")).rejects.toThrow("access");
    as("mentor", "mentor");
    await expect(dal.listCourseMentors("c1")).rejects.toThrow("access");
  });
});

describe("lesson link", () => {
  it("is taken from the course's last lesson when none is typed", async () => {
    await addSession();
    as("teacher", "teacher");
    await createSession({ courseId: "c1", title: "Next", startsAt: new Date(T0.getTime() + 86_400_000).toISOString(), durationMin: 60 });
    const { sessions } = await getStore();
    expect(await sessions.findOne({ title: "Next" })).toMatchObject({ meetingUrl: MEET });
  });
});
