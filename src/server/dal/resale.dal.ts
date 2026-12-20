import "server-only";
import { assertPermission } from "@/server/auth";
import { invalidate } from "@/server/cache";
import { getStore, newId, patch } from "@/server/db";
import type { Module } from "@/server/db/schema";
import { NotFoundError, TeamError } from "@/server/errors";
import { NOT_RESOLD, instructorScope } from "./_scope";
import { loadUsers } from "./dto";
import { renewJoinCode } from "./tests.dal";

export interface ResaleSourceDto {
  id: string;
  title: string;
  teacherName: string;
  lessons: number;
}

export interface ResaleGroupDto {
  id: string;
  title: string;
  sourceTitle: string;
  teacherName: string;
  /** Somoni. */
  price: number;
  students: number;
  mentors: number;
  status: "published" | "archived";
  code: string | null;
  createdAt: string;
}

/** The published courses of the senior teacher and his team that he may make groups from. */
export async function listResaleSources(): Promise<ResaleSourceDto[]> {
  const user = await assertPermission("resale:manage");
  const { courses } = await getStore();
  const rows = await courses.find({ ...(await instructorScope(user)), status: "published", ...NOT_RESOLD }, { fields: ["id", "title", "instructorId", "lessonsCount"], sort: { title: 1 } });
  const teachers = await loadUsers(rows.map((c) => c.instructorId));
  return rows.map((c) => ({ id: c.id, title: c.title, teacherName: teachers.get(c.instructorId)?.name ?? "—", lessons: c.lessonsCount }));
}

/** The groups this senior teacher has resold, newest first. */
export async function listResaleGroups(): Promise<ResaleGroupDto[]> {
  const user = await assertPermission("resale:manage");
  const { courses, joinCodes } = await getStore();
  const rows = await courses.find({ resellerId: user.id }, { fields: ["id", "title", "instructorId", "resaleOf", "price", "studentsCount", "mentorIds", "status", "createdAt"], sort: { createdAt: -1 } });
  if (!rows.length) return [];
  const [sources, teachers, codes] = await Promise.all([
    courses.find({ id: { $in: [...new Set(rows.flatMap((c) => (c.resaleOf ? [c.resaleOf] : [])))] } }, { fields: ["id", "title"] }),
    loadUsers(rows.map((c) => c.instructorId)),
    joinCodes.find({ courseId: { $in: rows.map((c) => c.id) } }),
  ]);
  const titles = new Map(sources.map((c) => [c.id, c.title]));
  const codeOf = new Map(codes.map((c) => [c.courseId, c.id]));
  return rows.map((c) => ({
    id: c.id,
    title: c.title,
    sourceTitle: (c.resaleOf && titles.get(c.resaleOf)) || "—",
    teacherName: teachers.get(c.instructorId)?.name ?? "—",
    price: c.price,
    students: c.studentsCount,
    mentors: c.mentorIds?.length ?? 0,
    status: c.status === "archived" ? "archived" : "published",
    code: codeOf.get(c.id) ?? null,
    createdAt: c.createdAt,
  }));
}

/**
 * Resells a course's lessons to a new group (a hub room, a class): a copy of the programme with its own price, its own
 * join code, its own students and its own mentors. The teacher of the source course teaches it. Nothing is paid
 * through the platform, so the price is what the senior teacher agreed with the group.
 */
export async function createResaleGroup(input: { sourceId: string; groupName: string; price: number }): Promise<string> {
  const user = await assertPermission("resale:manage");
  const { courses } = await getStore();
  const src = await courses.findOne({ id: input.sourceId, ...(await instructorScope(user)), status: "published", ...NOT_RESOLD });
  if (!src) throw new TeamError("sourceNotFound");

  const id = newId("c");
  const modules: Module[] = src.modules.map((m, mi) => ({
    id: `${id}-m${mi + 1}`,
    title: m.title,
    lessons: m.lessons.map((l, li) => ({ ...l, id: `${id}-m${mi + 1}-l${li + 1}` })),
  }));
  await courses.insert({
    id,
    title: `${src.title} · ${input.groupName}`,
    summary: src.summary,
    categoryId: src.categoryId,
    format: src.format,
    level: src.level,
    status: "published",
    instructorId: src.instructorId,
    price: input.price,
    rating: 0,
    reviewsCount: 0,
    studentsCount: 0,
    hue: src.hue,
    cover: src.cover,
    modules,
    lessonsCount: src.lessonsCount,
    minutes: src.minutes,
    createdAt: new Date().toISOString(),
    resaleOf: src.id,
    resellerId: user.id,
  });
  await renewJoinCode(id);
  await invalidate("public:"); // the copy is not listed, but the counters and the teacher's course count are cached
  return id;
}

/** Closes a group: its code stops working and it leaves the students' lists of open courses. */
export async function closeResaleGroup(courseId: string): Promise<void> {
  const user = await assertPermission("resale:manage");
  const { courses } = await getStore();
  if (!(await courses.update({ id: courseId, resellerId: user.id }, patch({ status: "archived" })))) throw new NotFoundError();
  await invalidate("public:");
}
