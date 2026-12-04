import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { db, newId } from "@/server/db";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import { hashPassword, verifyPassword } from "@/server/password";
import type { Role } from "@/types";
import { toUserDto, type UserDto } from "./dto";

export interface UserFilters {
  q?: string;
  role?: Role | "";
  status?: "active" | "suspended" | "";
  country?: string;
  from?: string;
  to?: string;
}

/* Public */

export async function listInstructors(opts: { category?: string; limit?: number } = {}) {
  return db.users
    .filter((u) => u.role === "teacher" && u.status === "active" && u.id !== "u-admin")
    .filter((u) => !opts.category || u.categoryId === opts.category)
    .map((u) => ({
      ...toUserDto(u),
      email: "", // never expose contact details on the public site
      phone: undefined,
      courses: db.courses.filter((c) => c.instructorId === u.id && c.status === "published").length,
    }))
    .sort((a, b) => (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0))
    .slice(0, opts.limit ?? 100);
}

/* Self */

export async function getProfile(): Promise<UserDto> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  const rec = db.users.find((u) => u.id === user.id)!;
  return toUserDto(rec);
}

export async function updateProfile(input: { name: string; email: string; phone?: string; country?: string; headline?: string; bio?: string }) {
  const user = await assertPermission("profile:edit-own");
  const rec = db.users.find((u) => u.id === user.id)!;
  const email = input.email.toLowerCase();
  if (db.users.some((u) => u.id !== rec.id && u.email.toLowerCase() === email)) throw new ForbiddenError("email-taken");
  rec.name = input.name;
  rec.email = email;
  rec.phone = input.phone || undefined;
  rec.country = input.country || undefined;
  if (rec.role !== "student") {
    rec.headline = input.headline || undefined;
    rec.bio = input.bio || undefined;
  }
}

export async function changePassword(current: string, next: string): Promise<boolean> {
  const user = await assertPermission("profile:edit-own");
  const rec = db.users.find((u) => u.id === user.id)!;
  if (!verifyPassword(current, rec.passwordHash)) return false;
  rec.passwordHash = hashPassword(next);
  return true;
}

/* Registration & lookup used by auth actions (no session yet) */

export function findUserByEmail(email: string) {
  const e = email.trim().toLowerCase();
  const u = db.users.find((x) => x.email.toLowerCase() === e);
  return u ? { id: u.id, role: u.role, status: u.status } : null;
}

export function registerUser(input: { name: string; email: string; password: string; role: "student" | "teacher" }): boolean {
  const email = input.email.trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === email)) return false;
  db.users.push({
    id: newId("u"),
    name: input.name,
    email,
    role: input.role,
    passwordHash: hashPassword(input.password),
    verified: false,
    status: "active",
    joinedAt: new Date().toISOString(),
    hue: Math.floor(Math.random() * 360),
  });
  return true;
}

/* Admin */

export async function listUsers(f: UserFilters = {}): Promise<UserDto[]> {
  await assertPermission("user:view");
  const q = f.q?.trim().toLowerCase();
  return db.users
    .filter((u) => !f.role || u.role === f.role)
    .filter((u) => !f.status || u.status === f.status)
    .filter((u) => !f.country || u.country === f.country)
    .filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    .filter((u) => !f.from || u.joinedAt.slice(0, 10) >= f.from)
    .filter((u) => !f.to || u.joinedAt.slice(0, 10) <= f.to)
    .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
    .map(toUserDto);
}

export async function listCountries(): Promise<string[]> {
  await assertPermission("user:view");
  return [...new Set(db.users.map((u) => u.country).filter((c): c is string => !!c))].sort();
}

export async function getUserDetail(id: string) {
  await assertPermission("user:view");
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new NotFoundError();
  const enrolled = db.enrollments.filter((e) => e.studentId === id);
  return {
    user: toUserDto(u),
    enrolled: enrolled.map((e) => {
      const c = db.courses.find((x) => x.id === e.courseId)!;
      const total = c.modules.reduce((n, m) => n + m.lessons.length, 0);
      return { id: c.id, title: c.title, progress: total ? Math.round((e.lessonsDone / total) * 100) : 0 };
    }),
    teaching: db.courses.filter((c) => c.instructorId === id).map((c) => ({ id: c.id, title: c.title, status: c.status })),
    certificates: db.certificates.filter((c) => c.studentId === id).length,
    spent: db.transactions.filter((t) => t.studentId === id && t.status === "paid").reduce((n, t) => n + t.amount, 0),
  };
}

export async function setUserRole(id: string, role: Role) {
  const admin = await assertPermission("user:manage");
  if (admin.id === id) throw new ForbiddenError("self");
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new NotFoundError();
  u.role = role;
}

export async function setUserStatus(id: string, status: "active" | "suspended") {
  const admin = await assertPermission("user:manage");
  if (admin.id === id) throw new ForbiddenError("self");
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new NotFoundError();
  u.status = status;
}
