import "server-only";
import { addDays, dayKey, todayKey } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { invalidate } from "@/server/cache";
import { getStore } from "@/server/db";
import { patch } from "@/server/db/types";
import { TeamError } from "@/server/errors";
import { instructorScope, teamMemberIds } from "./_scope";

/** How far back "last active" looks, and how far ahead the "next lessons" list looks. */
const ACTIVITY_DAYS = 14;
const LOOKAHEAD_DAYS = 7;
const UPCOMING_LIMIT = 8;

export interface TeamMemberDto {
  id: string;
  name: string;
  email: string;
  role: "teacher" | "mentor";
  status: "active" | "suspended";
  hue: number;
  headline?: string;
  /** Teacher: courses and groups he teaches. Mentor: classes he sits with. Archived ones do not count. */
  courses: number;
  /** Distinct students on those courses. */
  students: number;
  /** Last day (YYYY-MM-DD) within the last two weeks that the person used the portal; null if none. */
  lastActiveDay: string | null;
}

export interface TeamSessionDto {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  teacherName: string;
  startsAt: string;
  durationMin: number;
  /** The teacher has not added a meeting link, so nobody can start the lesson. */
  noLink: boolean;
  /** Nobody sits with the class: the lesson would start with no one in the room. */
  noMentor: boolean;
}

export interface TeamOverviewDto {
  members: TeamMemberDto[];
  totals: { teachers: number; mentors: number; courses: number; students: number };
  upcoming: TeamSessionDto[];
}

const sessionIssues = (s: Pick<TeamSessionDto, "noLink" | "noMentor">) => s.noLink || s.noMentor;
export const needsAttention = (rows: TeamSessionDto[]) => rows.filter(sessionIssues);

async function loadMembers(leadId: string): Promise<TeamMemberDto[]> {
  const ids = await teamMemberIds(leadId);
  if (!ids.length) return [];
  const { users, courses, enrollments, activity } = await getStore();
  const people = await users.find({ id: { $in: ids } }, { fields: ["id", "name", "email", "role", "status", "hue", "headline"] });
  const staff = people.filter((u) => u.role === "teacher" || u.role === "mentor");
  const teacherIds = staff.filter((u) => u.role === "teacher").map((u) => u.id);
  const mentorIds = staff.filter((u) => u.role === "mentor").map((u) => u.id);

  const since = addDays(todayKey(), 1 - ACTIVITY_DAYS);
  const [taught, sitsWith, seen] = await Promise.all([
    teacherIds.length ? courses.find({ instructorId: { $in: teacherIds }, status: { $ne: "archived" } }, { fields: ["id", "instructorId"] }) : [],
    mentorIds.length ? courses.find({ mentorIds: { $in: mentorIds }, status: { $ne: "archived" } }, { fields: ["id", "mentorIds"] }) : [],
    activity.find({ userId: { $in: staff.map((u) => u.id) }, day: { $gte: since } }, { fields: ["userId", "day"] }),
  ]);
  const courseIds = [...new Set([...taught, ...sitsWith].map((c) => c.id))];
  const enrolled = courseIds.length ? await enrollments.find({ courseId: { $in: courseIds } }, { fields: ["courseId", "studentId"] }) : [];
  const studentsOf = new Map<string, Set<string>>();
  for (const e of enrolled) studentsOf.set(e.courseId, (studentsOf.get(e.courseId) ?? new Set()).add(e.studentId));

  const coursesOf = new Map<string, string[]>();
  for (const c of taught) coursesOf.set(c.instructorId, [...(coursesOf.get(c.instructorId) ?? []), c.id]);
  for (const c of sitsWith) for (const m of c.mentorIds ?? []) coursesOf.set(m, [...(coursesOf.get(m) ?? []), c.id]);
  const lastSeen = new Map<string, string>();
  for (const a of seen) if (a.day > (lastSeen.get(a.userId) ?? "")) lastSeen.set(a.userId, a.day);

  return staff
    .map((u): TeamMemberDto => {
      const own = coursesOf.get(u.id) ?? [];
      const students = new Set<string>();
      for (const id of own) for (const s of studentsOf.get(id) ?? []) students.add(s);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role as "teacher" | "mentor",
        status: u.status,
        hue: u.hue,
        headline: u.headline,
        courses: new Set(own).size,
        students: students.size,
        lastActiveDay: lastSeen.get(u.id) ?? null,
      };
    })
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
}

/** The people on the signed-in senior teacher's team, with what each of them is doing. */
export async function listTeam(): Promise<TeamMemberDto[]> {
  const user = await assertPermission("team:manage");
  return loadMembers(user.id);
}

/** Everything the senior teacher's home page shows, in a handful of queries. */
export async function getTeamOverview(): Promise<TeamOverviewDto> {
  const user = await assertPermission("team:manage");
  const members = await loadMembers(user.id);
  const { courses, enrollments, sessions, users } = await getStore();

  const managed = await courses.find({ ...(await instructorScope(user)), status: { $ne: "archived" } }, { fields: ["id", "title", "instructorId", "mentorIds"] });
  const ids = managed.map((c) => c.id);
  const enrolled = ids.length ? await enrollments.find({ courseId: { $in: ids } }, { fields: ["studentId"] }) : [];

  const now = new Date();
  const soon = new Date(now.getTime() + LOOKAHEAD_DAYS * 86_400_000);
  const rows = ids.length
    ? await sessions.find({ courseId: { $in: ids }, status: "scheduled", startsAt: { $gte: now.toISOString(), $lte: soon.toISOString() } }, { sort: { startsAt: 1 }, limit: UPCOMING_LIMIT })
    : [];
  const byCourse = new Map(managed.map((c) => [c.id, c]));
  const teachers = new Map((await users.find({ id: { $in: [...new Set(managed.map((c) => c.instructorId))] } }, { fields: ["id", "name"] })).map((u) => [u.id, u.name]));

  return {
    members,
    totals: {
      teachers: members.filter((m) => m.role === "teacher").length,
      mentors: members.filter((m) => m.role === "mentor").length,
      courses: managed.length,
      students: new Set(enrolled.map((e) => e.studentId)).size,
    },
    upcoming: rows.flatMap((s) => {
      const c = byCourse.get(s.courseId);
      if (!c) return [];
      return [{
        id: s.id,
        title: s.title,
        courseId: c.id,
        courseTitle: c.title,
        teacherName: teachers.get(c.instructorId) ?? "—",
        startsAt: s.startsAt,
        durationMin: s.durationMin,
        noLink: !s.meetingUrl,
        noMentor: !c.mentorIds?.length,
      }];
    }),
  };
}

/** Adds an existing teacher or mentor (found by email) to the team. An admin makes people teachers and mentors first. */
export async function addTeamMember(email: string): Promise<void> {
  const user = await assertPermission("team:manage");
  const { users } = await getStore();
  const person = await users.findOne({ email: email.trim().toLowerCase() }, { fields: ["id", "role", "status", "leadId"] });
  if (!person || person.status !== "active" || (person.role !== "teacher" && person.role !== "mentor")) throw new TeamError("memberNotFound");
  if (person.leadId && person.leadId !== user.id) throw new TeamError("inAnotherTeam");
  if (person.leadId === user.id) return;
  await users.update({ id: person.id }, patch({ leadId: user.id }));
}

/** Takes a person off the team. Their courses stay theirs; the senior teacher simply stops managing them. */
export async function removeTeamMember(memberId: string): Promise<void> {
  const user = await assertPermission("team:manage");
  const { users } = await getStore();
  const person = await users.findOne({ id: memberId }, { fields: ["id", "leadId"] });
  if (!person || person.leadId !== user.id) throw new TeamError("notInTeam");
  await users.update({ id: person.id }, patch({ leadId: undefined }));
}

/* -------------------------------------------------------------------------- */
/* Visibility on the public "our teachers" page                                */
/* -------------------------------------------------------------------------- */

export async function getDirectoryVisibility(): Promise<boolean> {
  const user = await assertPermission("team:manage");
  const { users } = await getStore();
  return (await users.findOne({ id: user.id }, { fields: ["showInDirectory"] }))?.showInDirectory === true;
}

export async function setDirectoryVisibility(listed: boolean): Promise<void> {
  const user = await assertPermission("team:manage");
  const { users } = await getStore();
  await users.update({ id: user.id }, patch({ showInDirectory: listed }));
  await invalidate("public:"); // the public teachers list and its counter
}

/** Whole days since `day` (YYYY-MM-DD), for "active 2 days ago". Today is 0. */
export function daysSince(day: string, now = new Date()): number {
  return Math.max(0, Math.round((Date.parse(dayKey(now)) - Date.parse(day)) / 86_400_000));
}
