import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { can } from "@/lib/rbac";
import type { Role } from "@/types";

let current: { id: string; role: Role; name: string; email: string; hue: number };

vi.mock("@/server/auth", () => ({
  assertPermission: async (permission: string) => {
    const { can } = await import("@/lib/rbac");
    const { ForbiddenError } = await import("@/server/errors");
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
  getCurrentUser: async () => current,
}));
const notify = vi.fn();
vi.mock("@/server/notify", () => ({ notifyUsers: (...args: unknown[]) => notify(...args) }));

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { sendDueReminders } from "@/server/reminders";
import { completeLesson, getStudentCourse, listCourseRoster } from "./courses.dal";
import { getStudentToday } from "./today.dal";
import { getAssignmentReview, getMyAssignment, gradeSubmission, listMyAssignments, returnSubmission, submitWork } from "./homework.dal";
import { applyToTeach, decideApplication, getMyApplication, listApplications } from "./teacher-applications.dal";
import { getJoinCode, joinCourse, renewJoinCode } from "./tests.dal";
import { getTestResults } from "./tests.dal";
import { registerUser } from "./users.dal";
import { resetRateLimits } from "@/server/rate-limit";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const NOW = Date.parse("2026-12-17T10:00:00Z");
const DAY = 86_400_000;
const lesson = (id: string) => ({ id, title: id, durationMin: 30, kind: "video" as const, youtubeId: "yt" });

beforeEach(async () => {
  notify.mockClear();
  resetRateLimits();
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  for (const [id, role] of [["s1", "student"], ["s2", "student"], ["t1", "teacher"], ["t2", "teacher"], ["admin", "admin"], ["mentor", "mentor"]] as Array<[string, Role]>) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 } as never);
  }
  const course = (id: string, instructorId: string, status: string) =>
    store.courses.insert({
      id, title: id, summary: "s", categoryId: "mmt", format: "live", level: "beginner", status, instructorId, price: 0,
      rating: 0, reviewsCount: 0, studentsCount: 0, hue: 0, createdAt: new Date().toISOString(),
      modules: [{ id: `${id}-m1`, title: "M", lessons: [lesson(`${id}-l1`), lesson(`${id}-l2`)] }], lessonsCount: 2, minutes: 60,
    } as never);
  await course("c1", "t1", "published");
  await course("c-draft", "t1", "draft");
  await course("c-pending", "t1", "pending");
  await store.enrollments.insert({ id: "e1", courseId: "c1", studentId: "s1", lessonsDone: 0, enrolledAt: new Date(NOW - DAY).toISOString() } as never);
  await store.enrollments.insert({ id: "e2", courseId: "c1", studentId: "s2", lessonsDone: 0, enrolledAt: new Date(NOW - DAY).toISOString() } as never);
  await store.assignments.insert({ id: "a1", courseId: "c1", title: "Essay", dueAt: new Date(NOW + DAY).toISOString(), maxScore: 10, status: "open" });
});

describe("becoming a teacher", () => {
  it("is never decided at sign-up: a new account is always a student", async () => {
    await registerUser({ name: "New Person", email: "new@x.test", password: "password123" });
    const { users } = await getStore();
    expect((await users.findOne({ email: "new@x.test" }))?.role).toBe("student");
    // The register helper no longer even takes a role.
    expect(registerUser.length).toBe(1);
  });

  it("goes through an application that an admin approves", async () => {
    as("s1", "student");
    expect(await getMyApplication()).toEqual({ status: "none" });
    await applyToTeach({ about: "  Maths, 8 years  ", contact: " +992 900 00 00 00 " }, NOW);
    expect(await getMyApplication()).toMatchObject({ status: "pending" });
    await expect(applyToTeach({ about: "again", contact: "x" }, NOW)).rejects.toMatchObject({ code: "alreadyPending" });

    // Only an admin sees and decides the queue.
    as("t1", "teacher");
    await expect(listApplications()).rejects.toThrow();
    await expect(decideApplication("s1", "approve")).rejects.toThrow();
    as("admin", "admin");
    const queue = await listApplications();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ userId: "s1", about: "Maths, 8 years", contact: "+992 900 00 00 00" });

    await decideApplication("s1", "approve");
    const { users } = await getStore();
    const s1 = await users.findOne({ id: "s1" });
    expect(s1?.role).toBe("teacher");
    expect(s1?.teacherApplication).toBeUndefined();
    expect(notify).toHaveBeenCalledWith(["s1"], expect.objectContaining({ kind: "teacher-approved" }));
    await expect(decideApplication("s1", "approve")).rejects.toMatchObject({ code: "notFound" });
  });

  it("keeps the reason of a rejection and makes the person wait before applying again", async () => {
    as("s1", "student");
    await applyToTeach({ about: "x".repeat(40), contact: "@s1" }, NOW);
    as("admin", "admin");
    await decideApplication("s1", "reject", "  add your experience  ", NOW);
    as("s1", "student");
    const mine = await getMyApplication();
    expect(mine).toMatchObject({ status: "rejected", note: "add your experience" });
    await expect(applyToTeach({ about: "y".repeat(40), contact: "@s1" }, NOW + 2 * DAY)).rejects.toMatchObject({ code: "tooSoon" });
    await applyToTeach({ about: "y".repeat(40), contact: "@s1" }, NOW + 8 * DAY);
    expect((await getMyApplication()).status).toBe("pending");
    expect(notify).toHaveBeenCalledWith(["s1"], expect.objectContaining({ kind: "teacher-rejected" }));
  });

  it("is open to students only", async () => {
    as("t1", "teacher");
    await expect(applyToTeach({ about: "x".repeat(40), contact: "@t1" })).rejects.toMatchObject({ code: "notStudent" });
  });
});

describe("a join code does not bypass the approval of a course", () => {
  it("opens only an approved (published) course", async () => {
    as("t1", "teacher");
    const code = await renewJoinCode("c1");
    expect(await getJoinCode("c1")).toBe(code);
    // No code can be made for a course the admin has not approved.
    for (const id of ["c-draft", "c-pending"]) await expect(renewJoinCode(id)).rejects.toMatchObject({ code: "notPublished" });

    // A code made while the course was published stops working once it is not published any more.
    const { courses, joinCodes } = await getStore();
    await joinCodes.insert({ id: "DRAFTCODE", courseId: "c-draft" });
    await courses.update({ id: "c1" }, { $set: { status: "pending" } });
    as("s1", "student");
    for (const bad of [code, "DRAFTCODE"]) await expect(joinCourse(bad)).rejects.toMatchObject({ code: "badCode" });
    await courses.update({ id: "c1" }, { $set: { status: "published" } });
    as("t2", "teacher");
    await expect(renewJoinCode("c1")).rejects.toThrow(); // somebody else's course
  });

  it("is a permission of its own", () => {
    expect(can("teacher", "course:join-code")).toBe(true);
    expect(can("mentor", "course:join-code")).toBe(false);
    expect(can("student", "course:join-code")).toBe(false);
  });
});

describe("lesson progress", () => {
  it("goes lesson by lesson, counts a double tap once and completes the course", async () => {
    as("s1", "student");
    await expect(completeLesson("c1", "c1-l2")).rejects.toThrow(); // cannot skip ahead
    await expect(completeLesson("c1", "nope")).rejects.toThrow();
    expect(await completeLesson("c1", "c1-l1", new Date(NOW))).toEqual({ lessonsDone: 1, total: 2, completed: false });
    expect(await completeLesson("c1", "c1-l1")).toMatchObject({ lessonsDone: 1 }); // second tap: nothing changes

    const { enrollments, lessonLog } = await getStore();
    expect((await lessonLog.find({ studentId: "s1" })).map((l) => l.lessonId)).toEqual(["c1-l1"]);
    expect((await enrollments.findOne({ id: "e1" }))?.completedAt).toBeUndefined();

    const finishedAt = new Date(NOW + 16 * 60_000); // 30-minute lesson: half of it has passed since the first one
    expect(await completeLesson("c1", "c1-l2", finishedAt)).toEqual({ lessonsDone: 2, total: 2, completed: true });
    expect((await enrollments.findOne({ id: "e1" }))?.completedAt).toBe(finishedAt.toISOString());
    expect(await lessonLog.count({ studentId: "s1" })).toBe(2);
  });

  it("is for the enrolled student only", async () => {
    as("t1", "teacher");
    await expect(completeLesson("c1", "c1-l1")).rejects.toThrow();
    as("mentor", "mentor");
    await expect(completeLesson("c1", "c1-l1")).rejects.toThrow();
    const { users } = await getStore();
    await users.insert({ id: "s3", name: "s3", email: "s3@x.test", role: "student", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 } as never);
    as("s3", "student");
    await expect(completeLesson("c1", "c1-l1")).rejects.toMatchObject({ name: "NotFoundError" });
  });
});

describe("homework", () => {
  it("is handed in with an answer or a link, flagged late when the deadline has passed", async () => {
    as("s1", "student");
    await expect(submitWork("a1", {}, NOW)).rejects.toMatchObject({ code: "empty" });
    await expect(submitWork("a1", { link: "http://insecure.test/x" }, NOW)).rejects.toMatchObject({ code: "invalidLink" });
    await expect(submitWork("a1", { link: "javascript:alert(1)" }, NOW)).rejects.toMatchObject({ code: "invalidLink" });

    await submitWork("a1", { answer: "  my essay  ", link: "https://docs.test/a" }, NOW);
    let detail = await getMyAssignment("a1", NOW);
    expect(detail).toMatchObject({ status: "submitted", late: false, answer: "my essay", link: "https://docs.test/a", canSubmit: true });

    // Handing in again replaces the work (still one row); after the deadline it is late.
    await submitWork("a1", { answer: "better essay" }, NOW + 2 * DAY);
    detail = await getMyAssignment("a1", NOW + 2 * DAY);
    expect(detail).toMatchObject({ status: "submitted", late: true, answer: "better essay" });
    expect(detail.link).toBeUndefined();
    const { submissions } = await getStore();
    expect(await submissions.count({ assignmentId: "a1", studentId: "s1" })).toBe(1);
  });

  it("shows missing work once the deadline has passed", async () => {
    as("s2", "student");
    expect((await listMyAssignments(NOW))[0]).toMatchObject({ id: "a1", status: "assigned" });
    expect((await listMyAssignments(NOW + 2 * DAY))[0]).toMatchObject({ id: "a1", status: "missing" });
  });

  it("is graded by the teacher of the course, within the maximum, and then final for the student", async () => {
    as("s1", "student");
    await submitWork("a1", { answer: "essay" }, NOW);
    await expect(gradeSubmission("a1", "s1", 5)).rejects.toThrow(); // a student cannot grade

    as("t2", "teacher");
    await expect(gradeSubmission("a1", "s1", 5)).rejects.toMatchObject({ name: "ForbiddenError" }); // another teacher's course
    await expect(getAssignmentReview("a1")).rejects.toMatchObject({ name: "ForbiddenError" });

    as("t1", "teacher");
    await expect(gradeSubmission("a1", "s1", 11)).rejects.toMatchObject({ code: "badScore" });
    await expect(gradeSubmission("a1", "s1", -1)).rejects.toMatchObject({ code: "badScore" });
    await expect(gradeSubmission("a1", "s1", 7.5)).rejects.toMatchObject({ code: "badScore" });
    await expect(gradeSubmission("a1", "s1", Number.NaN)).rejects.toMatchObject({ code: "badScore" });
    await expect(gradeSubmission("a1", "s2", 5)).rejects.toMatchObject({ code: "notSubmitted" }); // s2 handed in nothing

    await gradeSubmission("a1", "s1", 8, "  good  ", NOW);
    expect(notify).toHaveBeenCalledWith(["s1"], expect.objectContaining({ kind: "work-graded", params: { title: "Essay", score: "8", max: "10" } }));

    as("s1", "student");
    expect(await getMyAssignment("a1", NOW)).toMatchObject({ status: "graded", score: 8, feedback: "good", canSubmit: false });
    await expect(submitWork("a1", { answer: "sneaky edit" }, NOW)).rejects.toMatchObject({ code: "graded" });
  });

  it("can be sent back with a comment and handed in again", async () => {
    as("s1", "student");
    await submitWork("a1", { answer: "draft" }, NOW);
    as("t1", "teacher");
    await expect(returnSubmission("a1", "s1", "  ")).rejects.toMatchObject({ code: "noFeedback" });
    await returnSubmission("a1", "s1", "show the working", NOW);
    expect(notify).toHaveBeenCalledWith(["s1"], expect.objectContaining({ kind: "work-returned" }));
    await expect(gradeSubmission("a1", "s1", 5)).rejects.toMatchObject({ code: "notSubmitted" }); // nothing to grade until it comes back

    as("s1", "student");
    expect(await getMyAssignment("a1", NOW)).toMatchObject({ status: "returned", feedback: "show the working", canSubmit: true });
    await submitWork("a1", { answer: "full working" }, NOW);
    expect(await getMyAssignment("a1", NOW)).toMatchObject({ status: "submitted", answer: "full working" });
  });

  it("refuses work on a closed assignment and from outsiders", async () => {
    const { assignments, users } = await getStore();
    await assignments.update({ id: "a1" }, { $set: { status: "closed" } });
    as("s1", "student");
    await expect(submitWork("a1", { answer: "late" }, NOW)).rejects.toMatchObject({ code: "closed" });
    await assignments.update({ id: "a1" }, { $set: { status: "open" } });
    await users.insert({ id: "s9", name: "s9", email: "s9@x.test", role: "student", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 } as never);
    as("s9", "student");
    await expect(submitWork("a1", { answer: "x" }, NOW)).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(getMyAssignment("a1")).rejects.toMatchObject({ name: "NotFoundError" });
  });

  it("shows the teacher everyone in the class by name, those who handed in first", async () => {
    as("s2", "student");
    await submitWork("a1", { answer: "mine" }, NOW);
    as("t1", "teacher");
    const review = await getAssignmentReview("a1", NOW);
    expect(review.rows.map((r) => [r.studentId, r.status])).toEqual([["s2", "submitted"], ["s1", "assigned"]]);
    expect(JSON.stringify(review)).not.toContain("@x.test");
  });
});

describe("student e-mail stays out of the teacher's screens", () => {
  it("is shown to an admin only", async () => {
    as("t1", "teacher");
    expect((await listCourseRoster("c1")).every((r) => r.student.email === undefined)).toBe(true);
    as("admin", "admin");
    expect((await listCourseRoster("c1")).map((r) => r.student.email).sort()).toEqual(["s1@x.test", "s2@x.test"]);
  });

  it("is also left out of test results for a teacher", async () => {
    const { tests } = await getStore();
    await tests.insert({ id: "tt1", courseId: "c1", title: "T", status: "published", passingPercent: 50, questions: [], createdAt: new Date().toISOString() } as never);
    as("t1", "teacher");
    expect((await getTestResults("tt1")).rows.every((r) => r.email === undefined)).toBe(true);
    as("admin", "admin");
    expect((await getTestResults("tt1")).rows.every((r) => typeof r.email === "string")).toBe(true);
  });
});

describe("the pace of a lesson", () => {
  it("does not let a student tap through a course: 'done' takes about half the lesson", async () => {
    as("s1", "student");
    // The first lesson became current the day the student joined, so it can be finished now.
    await completeLesson("c1", "c1-l1", new Date(NOW));
    // The second became current just now: 30 minutes long, so 15 must pass.
    await expect(completeLesson("c1", "c1-l2", new Date(NOW + 60_000))).rejects.toMatchObject({ code: "tooFast" });
    await expect(completeLesson("c1", "c1-l2", new Date(NOW + 14 * 60_000))).rejects.toMatchObject({ code: "tooFast" });
    const { enrollments, lessonLog } = await getStore();
    expect((await enrollments.findOne({ id: "e1" }))?.lessonsDone).toBe(1);
    expect(await lessonLog.count({ studentId: "s1" })).toBe(1); // a refused tap leaves no trace
    expect(await completeLesson("c1", "c1-l2", new Date(NOW + 15 * 60_000))).toMatchObject({ completed: true });
  });

  it("starts the clock when the student joins, and tells the page how long is left", async () => {
    const { enrollments } = await getStore();
    as("s1", "student");
    await enrollments.update({ id: "e1" }, { $set: { enrolledAt: new Date().toISOString() } }); // joined a moment ago
    await expect(completeLesson("c1", "c1-l1")).rejects.toMatchObject({ code: "tooFast" });
    const detail = await getStudentCourse("c1");
    expect(detail.nextLessonWaitMin).toBeGreaterThan(13);
    expect(detail.nextLessonWaitMin).toBeLessThanOrEqual(15);
  });
});

describe("today (the student's first screen)", () => {
  const live = (over: Record<string, unknown> = {}) => ({ id: "cls", courseId: "c1", title: "Maths", startsAt: new Date(NOW - 10 * 60_000).toISOString(), durationMin: 60, room: "r", status: "live", ...over }) as never;

  it("lists what is waiting, in the order to do it", async () => {
    const { sessions, assignments, submissions, tests } = await getStore();
    await sessions.insert(live());
    await assignments.insert({ id: "a-late", courseId: "c1", title: "Late one", dueAt: new Date(NOW - DAY).toISOString(), maxScore: 10, status: "open" });
    await assignments.insert({ id: "a-redo", courseId: "c1", title: "Redo me", dueAt: new Date(NOW + 5 * DAY).toISOString(), maxScore: 10, status: "open" });
    await assignments.insert({ id: "a-far", courseId: "c1", title: "Far away", dueAt: new Date(NOW + 10 * DAY).toISOString(), maxScore: 10, status: "open" });
    await assignments.insert({ id: "a-shut", courseId: "c1", title: "Closed", dueAt: new Date(NOW - DAY).toISOString(), maxScore: 10, status: "closed" });
    await submissions.insert({ id: "sub", assignmentId: "a-redo", studentId: "s1", submittedAt: new Date(NOW - DAY).toISOString(), state: "returned", feedback: "again" } as never);
    await tests.insert({ id: "tt", courseId: "c1", title: "Mock exam", status: "published", questionCount: 5, questions: [], timeLimitMin: 20, passingPercent: 50, createdAt: new Date(NOW).toISOString() } as never);

    as("s1", "student");
    const today = await getStudentToday(NOW);
    expect(today.nextClass).toMatchObject({ id: "cls", live: true, courseTitle: "c1" });
    expect(today.work.map((w) => [w.id, w.kind])).toEqual([["a-redo", "redo"], ["a-late", "missing"], ["a1", "due"]]); // far and closed ones stay out
    expect(today.lessons).toEqual([{ courseId: "c1", courseTitle: "c1", title: "c1-l1", durationMin: 30, waitMin: 0 }]);
    expect(today.tests).toEqual([{ id: "tt", title: "Mock exam", courseTitle: "c1", inProgress: false, retake: false }]);
    expect(today.clear).toBe(false);
    expect(today.streak).toMatchObject({ days: 0 });
  });

  it("says so when nothing is waiting, and does not show a finished class or a handed-in piece of work", async () => {
    const { sessions, submissions, enrollments } = await getStore();
    await sessions.insert(live({ startsAt: new Date(NOW - 3 * 3_600_000).toISOString(), status: "ended" }));
    await submissions.insert({ id: "sub", assignmentId: "a1", studentId: "s2", submittedAt: new Date(NOW).toISOString(), state: "submitted" } as never);
    await enrollments.update({ id: "e2" }, { $set: { lessonsDone: 2, completedAt: new Date(NOW).toISOString() } });
    as("s2", "student");
    expect(await getStudentToday(NOW)).toMatchObject({ clear: true, work: [], lessons: [], tests: [] });
  });

  it("shows how long a lesson still has to be watched", async () => {
    as("s1", "student");
    await completeLesson("c1", "c1-l1", new Date(NOW));
    expect((await getStudentToday(NOW + 5 * 60_000)).lessons[0]).toMatchObject({ title: "c1-l2", waitMin: 10 });
  });

  it("is for students only", async () => {
    for (const [id, role] of [["t1", "teacher"], ["mentor", "mentor"], ["admin", "admin"]] as Array<[string, Role]>) {
      as(id, role);
      await expect(getStudentToday(NOW)).rejects.toMatchObject({ name: "ForbiddenError" });
    }
  });
});

describe("the nudge for a student who stopped studying", () => {
  const AT = Date.parse("2026-12-17T10:00:00Z"); // 15:00 in Dushanbe
  // The two students every test here starts with are not the ones being nudged: they have finished the course.
  beforeEach(async () => {
    const { enrollments } = await getStore();
    await enrollments.update({ id: { $in: ["e1", "e2"] } }, { $set: { completedAt: new Date(AT - DAY).toISOString() } }, { many: true });
  });
  const idleAndEnrolled = async (id: string, enrolledAgoDays: number) => {
    const { enrollments, users } = await getStore();
    await users.insert({ id, name: id, email: `${id}@x.test`, role: "student", verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0 } as never);
    await enrollments.insert({ id: `e_${id}`, courseId: "c1", studentId: id, lessonsDone: 0, enrolledAt: new Date(AT - enrolledAgoDays * DAY).toISOString() } as never);
  };

  it("goes once to a student who has done nothing for three days, then again three days later", async () => {
    await idleAndEnrolled("idle", 5);
    expect((await sendDueReminders(AT)).nudged).toBe(1);
    expect(notify).toHaveBeenCalledWith(["idle"], { kind: "nudge-idle", params: { course: "c1", title: "c1-l1" }, url: "/dashboard/courses/c1" });
    notify.mockClear();
    expect((await sendDueReminders(AT + 60_000)).nudged).toBe(0); // not every five minutes
    expect((await sendDueReminders(AT + 2 * DAY)).nudged).toBe(0);
    expect((await sendDueReminders(AT + 3 * DAY)).nudged).toBe(1); // still away: a gentle repeat
  });

  it("leaves alone students who studied lately, joined lately, or finished the course", async () => {
    const { lessonLog, enrollments } = await getStore();
    await idleAndEnrolled("busy", 6);
    await lessonLog.insert({ id: "ll", studentId: "busy", courseId: "c1", lessonId: "c1-l1", title: "x", at: new Date(AT - DAY).toISOString(), durationMin: 30, expireAt: new Date(AT + DAY) } as never);
    await idleAndEnrolled("new", 1);
    await idleAndEnrolled("done", 9);
    await enrollments.update({ id: "e_done" }, { $set: { completedAt: new Date(AT - 2 * DAY).toISOString() } });
    expect((await sendDueReminders(AT)).nudged).toBe(0);
  });

  it("is quiet at night, and sends one nudge per student however many courses they have", async () => {
    await idleAndEnrolled("idle", 5);
    const { courses, enrollments } = await getStore();
    await courses.insert({ id: "c2", title: "English", instructorId: "t1", status: "published", studentsCount: 1, lessonsCount: 1, modules: [{ id: "m", title: "M", lessons: [lesson("c2-l1")] }] } as never);
    await enrollments.insert({ id: "e_idle2", courseId: "c2", studentId: "idle", lessonsDone: 0, enrolledAt: new Date(AT - 8 * DAY).toISOString() } as never);
    const night = Date.parse("2026-12-17T00:00:00Z"); // 05:00 in Dushanbe
    expect((await sendDueReminders(night)).nudged).toBe(0);
    expect((await sendDueReminders(Date.parse("2026-12-17T10:30:00Z"))).nudged).toBe(0); // the scan runs in the first ten minutes of an hour
    expect((await sendDueReminders(AT)).nudged).toBe(1);
    // (The same run also sends the homework reminder, so count only the nudges.)
    expect(notify.mock.calls.filter(([, n]) => (n as { kind: string }).kind === "nudge-idle")).toHaveLength(1);
    // The other course was marked too, so it does not nudge an hour later.
    expect((await sendDueReminders(AT + 3_600_000)).nudged).toBe(0);
  });
});

describe("photos of the notebook", () => {
  const photo = (user: string, id = "abc-123") => `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1600/anvil/work/${user}/${id}`;
  beforeEach(() => vi.stubEnv("CLOUDINARY_URL", "cloudinary://1:s@demo"));
  afterEach(() => vi.unstubAllEnvs());

  it("are enough to hand work in, show to the teacher, and can be replaced later", async () => {
    as("s1", "student");
    await submitWork("a1", { images: [photo("s1", "one"), photo("s1", "two"), photo("s1", "one")] }, NOW); // a repeated photo counts once
    expect((await getMyAssignment("a1", NOW)).images).toEqual([photo("s1", "one"), photo("s1", "two")]);
    as("t1", "teacher");
    expect((await getAssignmentReview("a1", NOW)).rows.find((r) => r.studentId === "s1")!.images).toHaveLength(2);

    as("s1", "student");
    await submitWork("a1", { answer: "typed it up instead" }, NOW); // handing in again replaces the photos too
    expect((await getMyAssignment("a1", NOW)).images).toEqual([]);
  });

  it("must be the student's own uploads, at most five", async () => {
    as("s1", "student");
    for (const bad of [photo("s2"), photo("s1").replace("demo", "other"), photo("s1").replace("anvil/work", "anvil/avatar"), "https://evil.test/x.jpg", "javascript:alert(1)", photo("s1") + "?x=1", photo("s1").replace("f_auto,q_auto,c_limit,w_1600", "e_blur:2000")]) {
      await expect(submitWork("a1", { images: [bad] }, NOW), bad).rejects.toMatchObject({ code: "invalidImage" });
    }
    await expect(submitWork("a1", { images: ["a", "b", "c", "d", "e", "f"].map((id) => photo("s1", id)) }, NOW)).rejects.toMatchObject({ code: "tooManyImages" });
    const { submissions } = await getStore();
    expect(await submissions.count({ assignmentId: "a1" })).toBe(0);
    await submitWork("a1", { images: ["a", "b", "c", "d", "e"].map((id) => photo("s1", id)) }, NOW);
    expect((await getMyAssignment("a1", NOW)).images).toHaveLength(5);
  });

  it("are refused when uploads are not set up (no way to check where a photo came from)", async () => {
    vi.unstubAllEnvs();
    as("s1", "student");
    await expect(submitWork("a1", { images: [photo("s1")] }, NOW)).rejects.toMatchObject({ code: "invalidImage" });
  });

  it("can be signed for upload by a student for their work only, and not without limit", async () => {
    const { signUploadAction } = await import("@/features/media/actions");
    as("s1", "student");
    const signed = await signUploadAction("work");
    expect(signed?.url).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    expect(signed?.fields.public_id).toMatch(/^anvil\/work\/s1\/[\w-]+$/);
    expect(signed?.fields.allowed_formats).toBe("jpg,png,webp,heic");
    await expect(signUploadAction("avatar")).rejects.toThrow("forbidden"); // students do not upload profile pictures, covers or videos
    await expect(signUploadAction("video")).rejects.toThrow();
    as("t1", "teacher");
    await expect(signUploadAction("work")).rejects.toThrow("forbidden"); // a teacher has no work to attach

    as("s2", "student");
    for (let i = 0; i < 30; i++) expect(await signUploadAction("work")).not.toBeNull();
    await expect(signUploadAction("work")).rejects.toThrow("rate-limited");
  });
});

describe("guessing course codes", () => {
  it("is cut off after ten tries in ten minutes, for that student only", async () => {
    as("s1", "student");
    for (let i = 0; i < 10; i++) await expect(joinCourse("WRONGCODE")).rejects.toMatchObject({ code: "badCode" });
    await expect(joinCourse("WRONGCODE")).rejects.toMatchObject({ code: "rateLimited" });

    as("s2", "student");
    await expect(joinCourse("WRONGCODE")).rejects.toMatchObject({ code: "badCode" });
  });
});
