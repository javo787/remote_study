import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { notifyUsers } from "@/server/notify";
import { sendDueReminders } from "./reminders";

const notify = vi.mocked(notifyUsers);
const T0 = new Date("2026-12-14T10:00:00.000Z").getTime();
const min = (n: number) => new Date(T0 + n * 60_000).toISOString();

async function addSession(over: Record<string, unknown> = {}) {
  const { sessions } = await getStore();
  await sessions.insert({ id: "s1", courseId: "c1", title: "Lesson", startsAt: min(25), durationMin: 60, room: "In the app", status: "scheduled", ...over } as never);
}

beforeEach(async () => {
  notify.mockClear();
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  await store.courses.insert({ id: "c1", title: "ММТ", instructorId: "teacher", mentorIds: ["mentor"], status: "published", studentsCount: 2 } as never);
  await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "ann", lessonsDone: 0, enrolledAt: min(-1000) });
  await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "bob", lessonsDone: 0, enrolledAt: min(-1000) });
});
afterEach(() => vi.restoreAllMocks());

describe("class reminders", () => {
  it("tells the students, the mentor and the teacher once, with the minutes left", async () => {
    await addSession();
    expect(await sendDueReminders(T0)).toEqual({ sessions: 1, assignments: 0, ended: 0, nudged: 0 });

    const by = (who: string) => notify.mock.calls.find(([ids]) => ids.includes(who))![1];
    expect(by("ann")).toMatchObject({ kind: "session-reminder", params: { course: "ММТ", title: "Lesson", min: "25" }, url: "/dashboard/calendar" });
    expect(by("mentor")).toMatchObject({ url: "/mentor" });
    expect(by("teacher")).toMatchObject({ url: "/teacher/schedule" });
    expect(notify).toHaveBeenCalledTimes(3);

    notify.mockClear();
    expect(await sendDueReminders(T0 + 60_000)).toEqual({ sessions: 0, assignments: 0, ended: 0, nudged: 0 });
    expect(notify).not.toHaveBeenCalled();
  });

  it("leaves alone classes that are far away, cancelled, or began long ago", async () => {
    await addSession({ id: "far", startsAt: min(31) });
    await addSession({ id: "cancelled", status: "cancelled" });
    await addSession({ id: "gone", startsAt: min(-6) });
    expect((await sendDueReminders(T0)).sessions).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it("still reminds a class that began a minute ago (the scheduler was late)", async () => {
    await addSession({ startsAt: min(-1) });
    expect((await sendDueReminders(T0)).sessions).toBe(1);
    expect(notify.mock.calls[0]![1].params?.min).toBe("1");
  });

  it("does not remind a class whose creation notice already counted as the reminder", async () => {
    await addSession({ reminderSentAt: min(-1) });
    expect((await sendDueReminders(T0)).sessions).toBe(0);
  });
});

describe("assignment reminders", () => {
  it("goes only to students who have not handed in, once", async () => {
    const { assignments, submissions } = await getStore();
    await assignments.insert({ id: "a1", courseId: "c1", title: "Essay", dueAt: min(20 * 60), maxScore: 10, status: "open" });
    await submissions.insert({ id: "sub1", assignmentId: "a1", studentId: "ann", submittedAt: min(-5) });

    expect(await sendDueReminders(T0)).toEqual({ sessions: 0, assignments: 1, ended: 0, nudged: 0 });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]).toEqual([["bob"], { kind: "assignment-due", params: { course: "ММТ", title: "Essay" }, url: "/dashboard/calendar" }]);

    notify.mockClear();
    expect((await sendDueReminders(T0 + 60_000)).assignments).toBe(0);
  });

  it("ignores closed assignments and deadlines more than a day away", async () => {
    const { assignments } = await getStore();
    await assignments.insert({ id: "far", courseId: "c1", title: "Later", dueAt: min(25 * 60), maxScore: 10, status: "open" });
    await assignments.insert({ id: "closed", courseId: "c1", title: "Closed", dueAt: min(60), maxScore: 10, status: "closed" });
    expect((await sendDueReminders(T0)).assignments).toBe(0);
  });
});

describe("finished lessons", () => {
  const status = async (id: string) => (await (await getStore()).sessions.findOne({ id }))?.status;

  it("ends a lesson an hour after it should have finished, started or not, and keeps who started it", async () => {
    // Lessons are 60 minutes long; the grace is another hour.
    await addSession({ id: "taught", startsAt: min(-130), status: "live", startedAt: min(-129), startedBy: "mentor" });
    await addSession({ id: "missed", startsAt: min(-130), status: "scheduled" });
    const result = await sendDueReminders(T0);
    expect(result.ended).toBe(2);
    expect(await status("taught")).toBe("ended");
    expect(await status("missed")).toBe("ended");
    expect((await (await getStore()).sessions.findOne({ id: "taught" }))?.startedBy).toBe("mentor");
  });

  it("leaves a lesson alone while it is on, still inside the grace time, in the future, or cancelled", async () => {
    await addSession({ id: "on", startsAt: min(-30), status: "live" });
    await addSession({ id: "grace", startsAt: min(-90), status: "live" });
    await addSession({ id: "later", startsAt: min(600), status: "scheduled" });
    await addSession({ id: "off", startsAt: min(-300), status: "cancelled" });
    expect((await sendDueReminders(T0)).ended).toBe(0);
    expect([await status("on"), await status("grace"), await status("later"), await status("off")]).toEqual(["live", "live", "scheduled", "cancelled"]);
  });

  it("is safe to run twice", async () => {
    await addSession({ id: "done", startsAt: min(-200), status: "live" });
    expect((await sendDueReminders(T0)).ended).toBe(1);
    expect((await sendDueReminders(T0)).ended).toBe(0);
  });
});
