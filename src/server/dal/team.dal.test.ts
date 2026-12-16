import { beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { assignMentor } from "./broadcast.dal";
import { getManagedCourse, listManagedCourses, listPublicCourses, getPublicCourse } from "./courses.dal";
import { closeResaleGroup, createResaleGroup, listResaleGroups, listResaleSources } from "./resale.dal";
import { addTeamMember, getDirectoryVisibility, getTeamOverview, listTeam, removeTeamMember, setDirectoryVisibility } from "./team.dal";
import { joinCourse } from "./tests.dal";
import { listInstructors, setUserRole } from "./users.dal";

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};

const lesson = (id: string) => ({ id, title: id, durationMin: 30, kind: "video" as const, youtubeId: "yt" });

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const people: Array<[string, Role, Record<string, unknown>?]> = [
    ["senior", "senior", { showInDirectory: false }],
    ["senior2", "senior"],
    ["t1", "teacher", { leadId: "senior" }],
    ["t2", "teacher"],
    ["m1", "mentor", { leadId: "senior" }],
    ["m2", "mentor"],
    ["student", "student"],
    ["admin", "admin"],
  ];
  for (const [id, role, extra] of people) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: new Date().toISOString(), hue: 0, ...extra } as never);
  }
  const course = (id: string, instructorId: string, over: Record<string, unknown> = {}) =>
    store.courses.insert({
      id, title: id, summary: "s", categoryId: "mmt", format: "live", level: "beginner", status: "published", instructorId, price: 100,
      rating: 0, reviewsCount: 0, studentsCount: 0, hue: 0, createdAt: new Date().toISOString(),
      modules: [{ id: `${id}-m1`, title: "Module", lessons: [lesson(`${id}-m1-l1`), lesson(`${id}-m1-l2`)] }], lessonsCount: 2, minutes: 60, ...over,
    } as never);
  await course("c-t1", "t1");
  await course("c-t2", "t2");
  await course("c-senior", "senior");
});

describe("permissions", () => {
  it("gives the team permissions to the senior teacher alone, on top of everything a teacher can do", () => {
    expect(can("senior", "team:manage")).toBe(true);
    expect(can("senior", "resale:manage")).toBe(true);
    expect(can("senior", "course:create")).toBe(true);
    expect(can("senior", "session:broadcast")).toBe(true);
    for (const role of ["student", "teacher", "mentor", "admin"] as const) expect(can(role, "team:manage")).toBe(false);
    // Approving courses and money stay with the admin.
    expect(can("senior", "course:approve")).toBe(false);
    expect(can("senior", "finance:view")).toBe(false);
    expect(can("senior", "user:manage")).toBe(false);
  });
});

describe("the team", () => {
  it("adds teachers and mentors by email, once, and only if they are free", async () => {
    as("senior2", "senior");
    await expect(addTeamMember("student@x.test")).rejects.toMatchObject({ code: "memberNotFound" });
    await expect(addTeamMember("nobody@x.test")).rejects.toMatchObject({ code: "memberNotFound" });
    await expect(addTeamMember("senior@x.test")).rejects.toMatchObject({ code: "memberNotFound" });
    await expect(addTeamMember("t1@x.test")).rejects.toMatchObject({ code: "inAnotherTeam" });
    await addTeamMember(" T2@X.test ");
    await addTeamMember("t2@x.test"); // again: nothing changes
    await addTeamMember("m2@x.test");
    expect((await listTeam()).map((m) => m.id)).toEqual(["m2", "t2"]);
  });

  it("removes only the senior teacher's own people", async () => {
    as("senior2", "senior");
    await expect(removeTeamMember("t1")).rejects.toMatchObject({ code: "notInTeam" });
    await expect(removeTeamMember("nobody")).rejects.toMatchObject({ code: "notInTeam" });
    as("senior", "senior");
    await removeTeamMember("t1");
    expect((await listTeam()).map((m) => m.id)).toEqual(["m1"]);
    // Their course is theirs again and no longer visible to the former lead.
    await expect(getManagedCourse("c-t1")).rejects.toThrow("access");
  });

  it("is closed to everybody who is not a senior teacher", async () => {
    for (const role of ["student", "teacher", "mentor", "admin"] as const) {
      as("x", role);
      await expect(listTeam()).rejects.toThrow("access");
      await expect(addTeamMember("t2@x.test")).rejects.toThrow("access");
      await expect(removeTeamMember("t1")).rejects.toThrow("access");
    }
  });

  it("counts what each person is doing and flags lessons that cannot start", async () => {
    const { enrollments, sessions, courses } = await getStore();
    await enrollments.insert({ id: "e1", courseId: "c-t1", studentId: "student", lessonsDone: 0, enrolledAt: new Date().toISOString() });
    await courses.update({ id: "c-t1" }, { $set: { mentorIds: ["m1"] } });
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    await sessions.insert({ id: "s-ok", courseId: "c-t1", title: "Ready", startsAt: soon, durationMin: 60, room: "r", status: "scheduled", meetingUrl: "https://meet.google.com/abc-defg-hij" } as never);
    await sessions.insert({ id: "s-bad", courseId: "c-senior", title: "No link, no mentor", startsAt: soon, durationMin: 60, room: "r", status: "scheduled" } as never);
    as("senior", "senior");
    const team = await listTeam();
    expect(team.find((m) => m.id === "t1")).toMatchObject({ role: "teacher", courses: 1, students: 1, lastActiveDay: null });
    expect(team.find((m) => m.id === "m1")).toMatchObject({ role: "mentor", courses: 1, students: 1 });
    const o = await getTeamOverview();
    expect(o.totals).toEqual({ teachers: 1, mentors: 1, courses: 2, students: 1 });
    expect(o.upcoming.find((s) => s.id === "s-ok")).toMatchObject({ noLink: false, noMentor: false });
    expect(o.upcoming.find((s) => s.id === "s-bad")).toMatchObject({ noLink: true, noMentor: true });
  });
});

describe("running the team's courses", () => {
  it("shows the senior teacher his own courses and his team's, nobody else's", async () => {
    as("senior", "senior");
    expect((await listManagedCourses()).map((c) => c.id).sort()).toEqual(["c-senior", "c-t1"]);
    await expect(getManagedCourse("c-t1")).resolves.toMatchObject({ id: "c-t1" });
    await expect(getManagedCourse("c-t2")).rejects.toThrow("access");
    as("t1", "teacher");
    expect((await listManagedCourses()).map((c) => c.id)).toEqual(["c-t1"]);
    as("senior2", "senior");
    expect(await listManagedCourses()).toEqual([]);
  });

  it("lets a mentor of the team be given only by the team", async () => {
    // m1 belongs to `senior`; t2 is outside, t1 is inside.
    as("t2", "teacher");
    await expect(assignMentor("c-t2", "m1@x.test")).rejects.toMatchObject({ code: "mentorNotFound" });
    await assignMentor("c-t2", "m2@x.test"); // a mentor with no lead is free for anybody
    // Another senior teacher cannot borrow the mentor either, even for his own course.
    const { courses: all } = await getStore();
    await all.insert({ id: "c-senior2", title: "c-senior2", instructorId: "senior2", status: "published", studentsCount: 0 } as never);
    as("senior2", "senior");
    await expect(assignMentor("c-senior2", "m1@x.test")).rejects.toMatchObject({ code: "mentorNotFound" });
    as("t1", "teacher");
    await assignMentor("c-t1", "m1@x.test");
    as("senior", "senior");
    await assignMentor("c-senior", "m1@x.test");
    as("admin", "admin");
    await assignMentor("c-t2", "m1@x.test");
    const { courses } = await getStore();
    expect((await courses.findOne({ id: "c-t2" }))?.mentorIds?.sort()).toEqual(["m1", "m2"]);
  });
});

describe("appointing", () => {
  it("keeps a promoted teacher in the public list and clears the lead of anyone who stops being team staff", async () => {
    as("admin", "admin");
    await setUserRole("t1", "senior");
    const { users } = await getStore();
    expect(await users.findOne({ id: "t1" })).toMatchObject({ role: "senior", showInDirectory: true });
    expect((await users.findOne({ id: "t1" }))?.leadId).toBeUndefined();
    await setUserRole("m1", "student");
    expect((await users.findOne({ id: "m1" }))?.leadId).toBeUndefined();
    // A student who becomes a senior teacher starts hidden.
    await setUserRole("student", "senior");
    expect(await users.findOne({ id: "student" })).toMatchObject({ role: "senior", showInDirectory: false });
  });

  it("releases the whole team when a senior teacher is demoted", async () => {
    as("admin", "admin");
    await setUserRole("senior", "teacher");
    const { users } = await getStore();
    expect((await users.findOne({ id: "t1" }))?.leadId).toBeUndefined();
    expect((await users.findOne({ id: "m1" }))?.leadId).toBeUndefined();
    expect((await users.findOne({ id: "senior" }))?.showInDirectory).toBeUndefined();
  });
});

describe("the public teachers list", () => {
  it("shows a senior teacher only when he has chosen to be listed", async () => {
    as("senior", "senior");
    expect(await getDirectoryVisibility()).toBe(false);
    expect((await listInstructors()).map((i) => i.id).sort()).toEqual(["t1", "t2"]);
    await setDirectoryVisibility(true);
    expect(await getDirectoryVisibility()).toBe(true);
    expect((await listInstructors()).map((i) => i.id).sort()).toEqual(["senior", "t1", "t2"]);
    await setDirectoryVisibility(false);
    expect((await listInstructors()).map((i) => i.id).sort()).toEqual(["t1", "t2"]);
    as("t2", "teacher");
    await expect(setDirectoryVisibility(true)).rejects.toThrow("access");
  });
});

describe("resale", () => {
  it("makes a private group from a team course: own price, own code, same teacher, not in the catalogue", async () => {
    as("senior", "senior");
    expect((await listResaleSources()).map((s) => s.id).sort()).toEqual(["c-senior", "c-t1"]);
    const id = await createResaleGroup({ sourceId: "c-t1", groupName: "Rudaki hub", price: 250 });
    const { courses, joinCodes } = await getStore();
    const group = await courses.findOne({ id });
    expect(group).toMatchObject({ title: "c-t1 · Rudaki hub", instructorId: "t1", price: 250, status: "published", resaleOf: "c-t1", resellerId: "senior", studentsCount: 0, lessonsCount: 2 });
    expect(group?.modules[0]?.lessons.map((l) => l.id)).toEqual([`${id}-m1-l1`, `${id}-m1-l2`]);
    const code = await joinCodes.findOne({ courseId: id });
    expect(code?.id).toMatch(/^[A-Z2-9]{8}$/);

    const [mine] = await listResaleGroups();
    expect(mine).toMatchObject({ id, sourceTitle: "c-t1", teacherName: "t1", price: 250, students: 0, code: code!.id, status: "published" });
    // A group is not a course to sell on the site, and is not itself a source for further groups.
    expect((await listPublicCourses()).map((c) => c.id).sort()).toEqual(["c-senior", "c-t1", "c-t2"]);
    expect(await getPublicCourse(id)).toBeNull();
    expect((await listResaleSources()).map((s) => s.id)).not.toContain(id);
  });

  it("refuses courses outside the team, drafts, other groups, and anyone who is not a senior teacher", async () => {
    as("senior", "senior");
    await expect(createResaleGroup({ sourceId: "c-t2", groupName: "X group", price: 1 })).rejects.toMatchObject({ code: "sourceNotFound" });
    await expect(createResaleGroup({ sourceId: "nope", groupName: "X group", price: 1 })).rejects.toMatchObject({ code: "sourceNotFound" });
    const { courses } = await getStore();
    await courses.update({ id: "c-senior" }, { $set: { status: "draft" } });
    await expect(createResaleGroup({ sourceId: "c-senior", groupName: "X group", price: 1 })).rejects.toMatchObject({ code: "sourceNotFound" });
    const id = await createResaleGroup({ sourceId: "c-t1", groupName: "X group", price: 1 });
    await expect(createResaleGroup({ sourceId: id, groupName: "Y group", price: 1 })).rejects.toMatchObject({ code: "sourceNotFound" });
    for (const role of ["teacher", "admin", "mentor", "student"] as const) {
      as("t1", role);
      await expect(createResaleGroup({ sourceId: "c-t1", groupName: "Z group", price: 1 })).rejects.toThrow("access");
      await expect(listResaleGroups()).rejects.toThrow("access");
    }
  });

  it("keeps the senior teacher's price from the teacher who teaches the group", async () => {
    as("senior", "senior");
    const id = await createResaleGroup({ sourceId: "c-t1", groupName: "Rudaki hub", price: 250 });
    expect((await listManagedCourses()).find((c) => c.id === id)).toMatchObject({ price: 250, resale: true });
    as("t1", "teacher");
    expect((await listManagedCourses()).find((c) => c.id === id)).toMatchObject({ price: 0, priceHidden: true, resale: true });
    expect(await getManagedCourse(id)).toMatchObject({ price: 0, priceHidden: true });
    expect((await listManagedCourses()).find((c) => c.id === "c-t1")).toMatchObject({ price: 100 });
    as("admin", "admin");
    expect((await listManagedCourses()).find((c) => c.id === id)).toMatchObject({ price: 250 });
  });

  it("lets students in by the code and stops that when the group is closed", async () => {
    as("senior", "senior");
    const id = await createResaleGroup({ sourceId: "c-t1", groupName: "Rudaki hub", price: 250 });
    const { joinCodes, enrollments, courses } = await getStore();
    const code = (await joinCodes.findOne({ courseId: id }))!.id;
    as("student", "student");
    await expect(joinCourse(code)).resolves.toMatchObject({ courseTitle: "c-t1 · Rudaki hub" });
    expect(await enrollments.count({ courseId: id, studentId: "student" })).toBe(1);
    expect((await courses.findOne({ id }))?.studentsCount).toBe(1);

    as("senior2", "senior");
    await expect(closeResaleGroup(id)).rejects.toThrow("Not found");
    as("senior", "senior");
    await closeResaleGroup(id);
    expect((await listResaleGroups())[0]).toMatchObject({ status: "archived", students: 1 });
    await expect(closeResaleGroup("c-t1")).rejects.toThrow("Not found"); // not a group of his
    as("student", "student");
    await enrollments.remove({ courseId: id });
    await expect(joinCourse(code)).rejects.toThrow();
  });
});
