import "server-only";
import { addDays } from "@/lib/date";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { cached, invalidate } from "@/server/cache";
import { getStore, newId, patch } from "@/server/db";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import { localAuthEnabled } from "@/server/firebase-config";
import { hashPassword, verifyPassword } from "@/server/password";
import type { Role } from "@/types";
import { parseYouTubeId } from "@/lib/media";
import { LISTED_INSTRUCTORS, NOT_RESOLD } from "./_scope";
import { containsRegex } from "./_util";
import { USER_FIELDS, toUserDto, type PublicUser, type UserDto } from "./dto";

export interface UserFilters {
  q?: string;
  role?: Role | "";
  status?: "active" | "suspended" | "";
  country?: string;
  from?: string;
  to?: string;
}

const loadUser = async (id: string) => {
  const { users } = await getStore();
  return (await users.findOne({ id }, { fields: USER_FIELDS })) as unknown as PublicUser | null;
};

/* Public */

export async function listInstructors(opts: { category?: string; limit?: number } = {}) {
  return cached(`public:instructors:${JSON.stringify(opts)}`, 60, () => loadInstructors(opts));
}

async function loadInstructors(opts: { category?: string; limit?: number }) {
  const { users, courses, reviews } = await getStore();
  const teachers = (await users.find(
    { ...LISTED_INSTRUCTORS, status: "active", id: { $ne: "u-admin" } },
    { fields: USER_FIELDS, sort: { reviewsCount: -1 } },
  )) as unknown as PublicUser[];
  const published = await courses.find(
    { instructorId: { $in: teachers.map((t) => t.id) }, status: "published", ...NOT_RESOLD },
    { fields: ["id", "instructorId", "categoryId", "studentsCount", "price"] },
  );
  const marks = await reviews.find({ courseId: { $in: published.map((c) => c.id) }, status: "published" }, { fields: ["courseId", "rating"] });
  return teachers
    .map((u) => {
      const own = published.filter((c) => c.instructorId === u.id);
      const ids = new Set(own.map((c) => c.id));
      const got = marks.filter((r) => ids.has(r.courseId));
      // Subjects come from what the person actually teaches: approved teachers have no category of their own.
      const subjects = [...new Set([...own.map((c) => c.categoryId), ...(u.categoryId ? [u.categoryId] : [])])];
      return {
        ...toUserDto(u),
        email: "", // never expose contact details on the public site
        phone: undefined,
        rating: got.length ? got.reduce((n, r) => n + r.rating, 0) / got.length : u.rating,
        reviewsCount: got.length || u.reviewsCount || 0,
        subjects,
        courses: own.length,
        students: own.reduce((n, c) => n + (c.studentsCount ?? 0), 0),
        priceFrom: own.length ? Math.min(...own.map((c) => c.price)) : undefined,
      };
    })
    .filter((t) => !opts.category || t.subjects.includes(opts.category))
    .slice(0, opts.limit ?? 100);
}

/** Next live classes of these courses, for the teacher's page. The room link stays private. */
export async function upcomingClasses(courseIds: string[]) {
  const { sessions } = await getStore();
  const now = new Date().toISOString();
  return (await sessions.find({ courseId: { $in: courseIds }, startsAt: { $gte: now } }, { sort: { startsAt: 1 }, limit: 4, fields: ["id", "courseId", "title", "startsAt", "durationMin"] })) as Array<{ id: string; courseId: string; title: string; startsAt: string; durationMin: number }>;
}

/** Latest published reviews of these courses. Students are school children, so only the first name is public. */
export async function publicReviews(courseIds: string[]) {
  const { users, reviews } = await getStore();
  const list = await reviews.find({ courseId: { $in: courseIds }, status: "published" }, { sort: { createdAt: -1 }, limit: 6 });
  const people = await users.find({ id: { $in: list.map((r) => r.studentId) } }, { fields: ["id", "name"] });
  return list.map((r) => ({ id: r.id, rating: r.rating, title: r.title, text: r.text, author: people.find((p) => p.id === r.studentId)?.name.split(" ")[0] ?? "" }));
}

/* Self */

export async function getProfile(): Promise<UserDto> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  const rec = await loadUser(user.id);
  if (!rec) throw new UnauthorizedError();
  return toUserDto(rec);
}

export async function updateProfile(input: { name: string; email: string; phone?: string; country?: string; headline?: string; bio?: string; introVideo?: string; experienceYears?: string; languages?: string }) {
  const user = await assertPermission("profile:edit-own");
  const { users } = await getStore();
  // With Firebase the email is the account's identity there, so it cannot be edited here.
  const email = localAuthEnabled() ? input.email.toLowerCase() : undefined;
  if (email && (await users.findOne({ email, id: { $ne: user.id } }, { fields: ["id"] }))) throw new ForbiddenError("email-taken");
  await users.update(
    { id: user.id },
    patch({
      name: input.name,
      ...(email ? { email } : {}),
      phone: input.phone || undefined,
      country: input.country || undefined,
      ...(user.role !== "student" ? { headline: input.headline || undefined, bio: input.bio || undefined, introVideo: parseYouTubeId(input.introVideo), languages: input.languages?.split(",").filter((l) => ["tg", "ru", "en", "uz"].includes(l)).slice(0, 4) || undefined, experienceYears: input.experienceYears ? Number(input.experienceYears) : undefined } : {}),
    }),
  );  await invalidate("public:instructors"); // the public instructors page shows name / headline
}

export async function setAvatar(url: string) {
  const user = await assertPermission("profile:edit-own");
  const { users } = await getStore();
  await users.update({ id: user.id }, patch({ avatar: url }));
  await invalidate("public:");
}

export async function changePassword(current: string, next: string): Promise<boolean> {
  const user = await assertPermission("profile:edit-own");
  const { users } = await getStore();
  const rec = await users.findOne({ id: user.id }, { fields: ["id", "passwordHash"] });
  if (!rec || !verifyPassword(current, rec.passwordHash)) return false;
  await users.update({ id: user.id }, patch({ passwordHash: hashPassword(next) }));
  return true;
}

/* Registration & lookup used by auth actions (no session yet) */

export async function findUserByEmail(email: string) {
  const { users } = await getStore();
  const u = await users.findOne({ email: email.trim().toLowerCase() }, { fields: ["id", "role", "status"] });
  return u ? { id: u.id, role: u.role, status: u.status } : null;
}

export async function registerUser(input: { name: string; email: string; password: string }): Promise<boolean> {
  const { users } = await getStore();
  const email = input.email.trim().toLowerCase();
  if (await users.findOne({ email }, { fields: ["id"] })) return false;
  try {
    await users.insert({
      id: newId("u"),
      name: input.name,
      email,
      // Always a student: teaching is applied for (see teacher-applications.dal) and granted by an admin.
      role: "student",
      passwordHash: hashPassword(input.password),
      verified: false,
      status: "active",
      joinedAt: new Date().toISOString(),
      hue: Math.floor(Math.random() * 360),
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false; // lost a race against another sign-up
    throw err;
  }
  await invalidate("public:stats");
  return true;
}

/* Admin */

export async function listUsers(f: UserFilters = {}): Promise<UserDto[]> {
  await assertPermission("user:view");
  const { users } = await getStore();
  const q = f.q?.trim();
  const rows = (await users.find(
    {
      ...(f.role ? { role: f.role } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(f.country ? { country: f.country } : {}),
      ...(q ? { $or: [{ name: containsRegex(q) }, { email: containsRegex(q) }] } : {}),
      ...(f.from || f.to ? { joinedAt: { ...(f.from ? { $gte: f.from } : {}), ...(f.to ? { $lt: addDays(f.to, 1) } : {}) } } : {}),
    },
    { fields: USER_FIELDS, sort: { joinedAt: -1 } },
  )) as unknown as PublicUser[];
  return rows.map(toUserDto);
}

export async function listCountries(): Promise<string[]> {
  await assertPermission("user:view");
  const { users } = await getStore();
  return ((await users.distinct("country")) as string[]).filter(Boolean).sort();
}

export async function getUserDetail(id: string) {
  await assertPermission("user:view");
  const u = await loadUser(id);
  if (!u) throw new NotFoundError();
  const { users, enrollments, courses, certificates, transactions } = await getStore();
  const enrolled = await enrollments.find({ studentId: id }, { fields: ["courseId", "lessonsDone"] });
  const [enrolledCourses, teaching, certs, paid] = await Promise.all([
    courses.find({ id: { $in: enrolled.map((e) => e.courseId) } }, { fields: ["id", "title", "lessonsCount"] }),
    courses.find({ instructorId: id }, { fields: ["id", "title", "status"] }),
    certificates.count({ studentId: id }),
    transactions.find({ studentId: id, status: "paid" }, { fields: ["amount"] }),
  ]);
  const byId = new Map(enrolledCourses.map((c) => [c.id, c]));
  const leadId = (await users.findOne({ id }, { fields: ["leadId"] }))?.leadId;
  const [team, lead] = await Promise.all([
    u.role === "senior" ? users.find({ leadId: id }, { fields: ["id", "name", "role"], sort: { name: 1 } }) : [],
    leadId ? users.findOne({ id: leadId }, { fields: ["id", "name"] }) : null,
  ]);
  return {
    user: toUserDto(u),
    /** A senior teacher's people, and the senior teacher a teacher or mentor belongs to. */
    team: team.map((m) => ({ id: m.id, name: m.name, role: m.role })),
    lead: lead ? { id: lead.id, name: lead.name } : null,
    enrolled: enrolled.flatMap((e) => {
      const c = byId.get(e.courseId);
      return c ? [{ id: c.id, title: c.title, progress: c.lessonsCount ? Math.round((e.lessonsDone / c.lessonsCount) * 100) : 0 }] : [];
    }),
    teaching: teaching.map((c) => ({ id: c.id, title: c.title, status: c.status })),
    certificates: certs,
    spent: paid.reduce((n, t) => n + t.amount, 0),
  };
}

/** Roles that can belong to a senior teacher's team. */
const TEAM_ROLES: readonly Role[] = ["teacher", "mentor"];

/**
 * The admin appoints (or removes) senior teachers here. Keeps the team consistent with the new role: someone who
 * stops being a teacher or mentor leaves their team, a senior teacher who stops being one releases his whole team,
 * and a teacher who is promoted stays in the public list until he chooses otherwise.
 */
export async function setUserRole(id: string, role: Role) {
  const admin = await assertPermission("user:manage");
  if (admin.id === id) throw new ForbiddenError("self");
  const { users } = await getStore();
  const before = await users.findOne({ id }, { fields: ["id", "role"] });
  if (!before) throw new NotFoundError();
  const promoted = role === "senior" && before.role !== "senior";
  await users.update(
    { id },
    patch({
      role,
      ...(TEAM_ROLES.includes(role) ? {} : { leadId: undefined }),
      ...(role === "senior" ? (promoted ? { showInDirectory: before.role === "teacher" } : {}) : { showInDirectory: undefined }),
    }),
  );
  if (before.role === "senior" && role !== "senior") await users.update({ leadId: id }, patch({ leadId: undefined }), { many: true });
  await invalidate("public:");
}

export async function setUserStatus(id: string, status: "active" | "suspended") {
  const admin = await assertPermission("user:manage");
  if (admin.id === id) throw new ForbiddenError("self");
  const { users } = await getStore();
  if (!(await users.update({ id }, patch({ status })))) throw new NotFoundError();
  await invalidate("public:");
}
