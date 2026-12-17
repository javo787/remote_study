import "server-only";
import { parseMeetingUrl, type MeetingProvider } from "@/lib/meeting-url";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { notifyUsers } from "@/server/notify";
import { patch } from "@/server/db/types";
import type { Role } from "@/types";
import { BroadcastError, ForbiddenError, NotFoundError } from "@/server/errors";
import { attendanceCounts, type AttendanceCounts } from "./attendance.dal";
import { mayWorkWithCourse, SESSION_OPEN_EARLY_MIN } from "./session-access";
import { canManageInstructor, instructorScope } from "./_scope";

/** A mentor can open a lesson this long before it starts, and until this long after it should have ended. */
export const BROADCAST_EARLY_MIN = SESSION_OPEN_EARLY_MIN;
export const BROADCAST_LATE_MIN = 60;
/** How far ahead the mentor's list looks. */
const LOOKAHEAD_DAYS = 7;
/** Lessons that ended recently stay on the list for a while, so a mentor can still see how the day went. */
const KEEP_AFTER_END_MIN = 180;

export interface BroadcastDto {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  startsAt: string;
  durationMin: number;
  /** null: the teacher has not added a link yet. The link itself never leaves the server. */
  provider: MeetingProvider | null;
  /** Set once somebody has opened the broadcast. */
  startedAt?: string;
  /** How far the class register of this lesson is: students marked, present, and on the course. */
  attendance: AttendanceCounts;
}

/** Which courses a person with the broadcast permission may work with. */
async function courseScope(user: { id: string; role: Role }) {
  return user.role === "mentor" ? { mentorIds: user.id } : instructorScope(user);
}

/** The lessons the signed-in mentor (or teacher, or admin) can start soon, with no addresses in them. */
export async function listBroadcasts(): Promise<BroadcastDto[]> {
  const user = await assertPermission("session:broadcast");
  const { courses, sessions } = await getStore();
  const mine = await courses.find(await courseScope(user), { fields: ["id", "title"] });
  if (!mine.length) return [];
  const titles = new Map(mine.map((c) => [c.id, c.title]));
  const rows = await sessions.find({ courseId: { $in: [...titles.keys()] } });

  const now = Date.now();
  const shown = rows
    .filter((s) => {
      if (s.status === "cancelled") return false;
      const start = Date.parse(s.startsAt);
      return start <= now + LOOKAHEAD_DAYS * 86_400_000 && start + (s.durationMin + KEEP_AFTER_END_MIN) * 60_000 >= now;
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const counts = await attendanceCounts(shown);
  return shown.map((s) => ({
      id: s.id,
      title: s.title,
      courseId: s.courseId,
      courseTitle: titles.get(s.courseId) ?? "",
      startsAt: s.startsAt,
      durationMin: s.durationMin,
      provider: parseMeetingUrl(s.meetingUrl)?.provider ?? null,
      startedAt: s.startedAt,
      attendance: counts.get(s.id) ?? { marked: 0, present: 0, total: 0 },
    }));
}

/**
 * The one place that hands out a meeting address. Checks that the caller is the mentor of this course (or its teacher,
 * or an admin), that the lesson is not cancelled and, for a mentor, that it is the right time; remembers who opened it
 * and when; and returns the address to redirect to.
 */
export async function startBroadcast(sessionId: string): Promise<{ url: string }> {
  const user = await assertPermission("session:broadcast");
  const { sessions, courses } = await getStore();
  const s = await sessions.findOne({ id: sessionId });
  if (!s) throw new NotFoundError();
  const course = await courses.findOne({ id: s.courseId }, { fields: ["id", "instructorId", "mentorIds"] });
  if (!course) throw new NotFoundError();

  if (!(await mayWorkWithCourse(user, course))) throw new ForbiddenError();
  if (s.status === "cancelled") throw new BroadcastError("cancelled");

  const link = parseMeetingUrl(s.meetingUrl);
  if (!link) throw new BroadcastError("noLink");

  if (user.role === "mentor") {
    const now = Date.now();
    const start = Date.parse(s.startsAt);
    if (now < start - BROADCAST_EARLY_MIN * 60_000) throw new BroadcastError("tooEarly");
    if (now > start + (s.durationMin + BROADCAST_LATE_MIN) * 60_000) throw new BroadcastError("tooLate");
  }

  // Who opened it first, and when, is kept; later visits (a mentor coming back to the tab) change nothing.
  const changes = {
    ...(s.status === "scheduled" ? { status: "live" as const } : {}),
    ...(s.startedAt ? {} : { startedAt: new Date().toISOString(), startedBy: user.id }),
  };
  if (Object.keys(changes).length) await sessions.update({ id: s.id }, patch(changes));
  return { url: link.url };
}

/* -------------------------------------------------------------------------- */
/* Teacher: who the mentors of a course are                                    */
/* -------------------------------------------------------------------------- */

async function managedCourse(courseId: string) {
  const user = await assertPermission("course:view-students");
  const { courses } = await getStore();
  const course = await courses.findOne({ id: courseId }, { fields: ["id", "title", "instructorId", "mentorIds"] });
  if (!course) throw new NotFoundError();
  if (!(await canManageInstructor(user, course.instructorId))) throw new ForbiddenError();
  return { course, user };
}

export interface MentorDto {
  id: string;
  name: string;
  email: string;
}

export async function listCourseMentors(courseId: string): Promise<MentorDto[]> {
  const { course } = await managedCourse(courseId);
  if (!course.mentorIds?.length) return [];
  const { users } = await getStore();
  const rows = await users.find({ id: { $in: course.mentorIds } }, { fields: ["id", "name", "email", "role"] });
  return rows.filter((u) => u.role === "mentor").map((u) => ({ id: u.id, name: u.name, email: u.email }));
}

/**
 * Gives a mentor (found by email) this course. Only people the admin has made mentors can be added. A mentor who
 * belongs to a senior teacher's team can be given only by that senior teacher, by a teacher of the same team, or by an
 * admin: nobody else may borrow the senior teacher's people.
 */
export async function assignMentor(courseId: string, email: string): Promise<void> {
  const { course, user } = await managedCourse(courseId);
  const { users, courses } = await getStore();
  const mentor = await users.findOne({ email: email.trim().toLowerCase() }, { fields: ["id", "role", "status", "leadId"] });
  if (!mentor || mentor.role !== "mentor" || mentor.status !== "active") throw new BroadcastError("mentorNotFound");
  if (mentor.leadId && user.role !== "admin" && mentor.leadId !== user.id) {
    const mine = await users.findOne({ id: user.id }, { fields: ["leadId"] });
    if (mine?.leadId !== mentor.leadId) throw new BroadcastError("mentorNotFound");
  }
  const isNew = !course.mentorIds?.includes(mentor.id);
  const ids = [...new Set([...(course.mentorIds ?? []), mentor.id])];
  await courses.update({ id: course.id }, patch({ mentorIds: ids }));
  if (isNew) notifyUsers([mentor.id], { kind: "mentor-assigned", params: { course: course.title }, url: "/mentor" });
}

export async function removeMentor(courseId: string, mentorId: string): Promise<void> {
  const { course } = await managedCourse(courseId);
  const { courses } = await getStore();
  const ids = (course.mentorIds ?? []).filter((id) => id !== mentorId);
  await courses.update({ id: course.id }, patch({ mentorIds: ids.length ? ids : undefined }));
}
