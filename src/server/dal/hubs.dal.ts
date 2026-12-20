import "server-only";
import { tally } from "@/lib/attendance";
import { assertPermission } from "@/server/auth";
import { invalidate } from "@/server/cache";
import { getStore, newId } from "@/server/db";
import { patch } from "@/server/db/types";
import type { HubRecord } from "@/server/db/schema";
import { HubError } from "@/server/errors";
import { LOW_ATTENDANCE_PERCENT, MIN_LESSONS_FOR_ATTENDANCE_FLAG } from "./class.dal";

/**
 * A hub is one room with a screen, a camera and a mentor. The platform's promise is that students there show better
 * results than in a city learning centre, so the owner needs the rooms side by side: same measures, same rules.
 * Admin only: it is about the business, not about any one class.
 */
export const NAME_MAX = 80;

export interface HubMetrics {
  students: number;
  /** Share of counted lessons attended (late is half). null until the first lesson was marked. */
  attendanceRate: number | null;
  /** Share of due assignments that were handed in. null when nothing was due yet. */
  homeworkRate: number | null;
  /** Average of finished, scored tests in percent. null before the first one. */
  testAvg: number | null;
  /** Lessons finished out of all lessons of the groups. null when the groups have no lessons. */
  progressRate: number | null;
  /** Students whose attendance is below the line. */
  lowAttendance: number;
}

export interface HubRow extends HubRecord {
  mentors: Array<{ id: string; name: string }>;
  groups: Array<{ id: string; title: string; students: number }>;
  metrics: HubMetrics;
}

export interface HubsOverview {
  hubs: HubRow[];
  /** Mentors who sit in no hub yet. */
  freeMentors: Array<{ id: string; name: string }>;
  /** Courses (groups) that study in no hub. */
  freeCourses: Array<{ id: string; title: string }>;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
}

export async function getHubsOverview(now = Date.now()): Promise<HubsOverview> {
  await assertPermission("hub:manage");
  const { hubs, users, courses, enrollments, attendance, assignments, submissions, tests, attempts } = await getStore();
  const [hubList, mentorList, courseList] = await Promise.all([
    hubs.find({}),
    users.find({ role: "mentor", status: "active" }, { fields: ["id", "name", "hubId"] }),
    courses.find({}, { fields: ["id", "title", "status", "hubId", "lessonsCount"] }),
  ]);
  const live = courseList.filter((c) => c.status !== "archived");
  const inHub = courseList.filter((c) => c.hubId);
  const ids = inHub.map((c) => c.id);

  const [enrolled, lines, work, exams] = ids.length
    ? await Promise.all([
        enrollments.find({ courseId: { $in: ids } }, { fields: ["courseId", "studentId", "lessonsDone"] }),
        attendance.find({ courseId: { $in: ids } }, { fields: ["courseId", "studentId", "status"] }),
        assignments.find({ courseId: { $in: ids } }),
        tests.find({ courseId: { $in: ids }, status: "published" }, { fields: ["id", "courseId"] }),
      ])
    : [[], [], [], []];
  const [subs, tries] = await Promise.all([
    work.length ? submissions.find({ assignmentId: { $in: work.map((a) => a.id) } }, { fields: ["assignmentId", "studentId", "state", "score"] }) : [],
    exams.length ? attempts.find({ testId: { $in: exams.map((t) => t.id) }, status: "finished", scored: true }, { fields: ["testId", "studentId", "score", "total"] }) : [],
  ]);
  const courseOfTest = new Map(exams.map((t) => [t.id, t.courseId]));

  const rows = hubList
    .map((hub): HubRow => {
      const groups = inHub.filter((c) => c.hubId === hub.id);
      const gid = new Set(groups.map((c) => c.id));
      const roster = enrolled.filter((e) => gid.has(e.courseId));
      const students = new Set(roster.map((e) => e.studentId));

      const dueWork = work.filter((a) => gid.has(a.courseId) && Date.parse(a.dueAt) <= now);
      let owed = 0;
      let handedIn = 0;
      for (const a of dueWork) {
        const here = roster.filter((e) => e.courseId === a.courseId);
        owed += here.length;
        const done = new Set(subs.filter((s) => s.assignmentId === a.id).map((s) => s.studentId));
        handedIn += here.filter((e) => done.has(e.studentId)).length;
      }

      const hubLines = lines.filter((l) => gid.has(l.courseId));
      const all = tally(hubLines.map((l) => l.status));
      let low = 0;
      for (const id of students) {
        const mine = tally(hubLines.filter((l) => l.studentId === id).map((l) => l.status));
        if (mine.marked >= MIN_LESSONS_FOR_ATTENDANCE_FLAG && mine.rate < LOW_ATTENDANCE_PERCENT) low += 1;
      }

      // One mark per student and test, the best attempt: a retake until the pass mark must not drag the average down.
      const bestMark = new Map<string, number>();
      for (const t of tries) {
        if (!gid.has(courseOfTest.get(t.testId) ?? "") || t.total <= 0) continue;
        const key = `${t.studentId}:${t.testId}`;
        bestMark.set(key, Math.max(bestMark.get(key) ?? 0, (t.score / t.total) * 100));
      }
      const marks = [...bestMark.values()];
      const lessonsTotal = roster.reduce((n, e) => n + (groups.find((g) => g.id === e.courseId)?.lessonsCount ?? 0), 0);

      return {
        ...hub,
        mentors: mentorList.filter((m) => m.hubId === hub.id).map((m) => ({ id: m.id, name: m.name })),
        groups: groups.map((g) => ({ id: g.id, title: g.title, students: roster.filter((e) => e.courseId === g.id).length })).sort((a, b) => a.title.localeCompare(b.title)),
        metrics: {
          students: students.size,
          attendanceRate: all.marked ? all.rate : null,
          homeworkRate: pct(handedIn, owed),
          testAvg: marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null,
          progressRate: pct(roster.reduce((n, e) => n + e.lessonsDone, 0), lessonsTotal),
          lowAttendance: low,
        },
      };
    })
    .sort((a, b) => Number(a.status === "archived") - Number(b.status === "archived") || a.name.localeCompare(b.name));

  return {
    hubs: rows,
    freeMentors: mentorList.filter((m) => !m.hubId).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name)),
    freeCourses: live.filter((c) => !c.hubId).map((c) => ({ id: c.id, title: c.title })).sort((a, b) => a.title.localeCompare(b.title)),
  };
}

async function activeHub(id: string) {
  const { hubs } = await getStore();
  const hub = await hubs.findOne({ id });
  if (!hub) throw new HubError("notFound");
  if (hub.status !== "active") throw new HubError("archived");
  return hub;
}

async function nameFree(name: string, exceptId?: string) {
  const { hubs } = await getStore();
  const taken = (await hubs.find({ status: "active" }, { fields: ["id", "name"] })).some((h) => h.id !== exceptId && h.name.toLowerCase() === name.toLowerCase());
  if (taken) throw new HubError("nameTaken");
}

export async function createHub(input: { name: string; city: string }, now = Date.now()): Promise<string> {
  await assertPermission("hub:manage");
  const name = cleanName(input.name);
  await nameFree(name);
  const { hubs } = await getStore();
  const id = newId("hub");
  await hubs.insert({ id, name, city: cleanName(input.city), status: "active", createdAt: new Date(now).toISOString() });
  return id;
}

export async function updateHub(id: string, input: { name: string; city: string }): Promise<void> {
  await assertPermission("hub:manage");
  const { hubs } = await getStore();
  if (!(await hubs.findOne({ id }, { fields: ["id"] }))) throw new HubError("notFound");
  const name = cleanName(input.name);
  await nameFree(name, id);
  await hubs.update({ id }, patch({ name, city: cleanName(input.city) }));
}

/** A closed hub keeps its history and its people, and can be brought back; nobody new can be put into it. */
export async function setHubArchived(id: string, archived: boolean): Promise<void> {
  await assertPermission("hub:manage");
  const { hubs } = await getStore();
  const hub = await hubs.findOne({ id });
  if (!hub) throw new HubError("notFound");
  if (!archived) await nameFree(hub.name, id);
  await hubs.update({ id }, patch({ status: archived ? "archived" : "active" }));
}

/** Puts a mentor in a hub (or takes them out with `null`). A mentor sits in one room. */
export async function assignMentorToHub(userId: string, hubId: string | null): Promise<void> {
  await assertPermission("hub:manage");
  const { users } = await getStore();
  const person = await users.findOne({ id: userId }, { fields: ["id", "role", "status"] });
  if (!person || person.role !== "mentor" || person.status !== "active") throw new HubError("notMentor");
  if (hubId) await activeHub(hubId);
  await users.update({ id: userId }, patch({ hubId: hubId ?? undefined }));
}

/** Puts a group (course) in the room it studies in, or takes it out with `null`. A group studies in one room. */
export async function assignCourseToHub(courseId: string, hubId: string | null): Promise<void> {
  await assertPermission("hub:manage");
  const { courses } = await getStore();
  if (!(await courses.findOne({ id: courseId }, { fields: ["id"] }))) throw new HubError("notFound");
  if (hubId) await activeHub(hubId);
  await courses.update({ id: courseId }, patch({ hubId: hubId ?? undefined }));
  await invalidate("public:");
}
