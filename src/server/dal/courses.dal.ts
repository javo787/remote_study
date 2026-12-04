import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { db, newId } from "@/server/db";
import type { Course, CourseFormat, CourseStatus, LessonKind, Module } from "@/server/db/schema";
import { lessonCount } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { toCourseDto, toPerson, userById, progressOf, type CourseDto, type PersonDto } from "./dto";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface EnrolledCourseDto extends CourseDto {
  enrollmentId: string;
  progress: number;
  lessonsDone: number;
  enrolledAt: string;
  completedAt?: string;
  state: "completed" | "inProgress" | "notStarted";
  nextLessonTitle?: string;
}

export interface ManagedCourseDto extends CourseDto {
  revenue: number;
  enrolledCount: number;
  completedCount: number;
}

export interface RosterEntryDto {
  enrollmentId: string;
  student: PersonDto & { email: string };
  courseId: string;
  courseTitle: string;
  lessons: number;
  lessonsDone: number;
  progress: number;
  state: "completed" | "inProgress" | "notStarted";
  enrolledAt: string;
}

export interface ReviewDto {
  id: string;
  courseId: string;
  courseTitle: string;
  student: PersonDto;
  rating: number;
  title: string;
  text: string;
  status: "published" | "pending" | "hidden";
  createdAt: string;
}

export interface CourseFilters {
  q?: string;
  status?: CourseStatus | "";
  category?: string;
  format?: CourseFormat | "";
  order?: "newest" | "oldest";
}

const stateOf = (done: number, total: number): "completed" | "inProgress" | "notStarted" =>
  done >= total && total > 0 ? "completed" : done > 0 ? "inProgress" : "notStarted";

const matches = (haystack: string[], q?: string) => {
  const needle = q?.trim().toLowerCase();
  return !needle || haystack.some((h) => h.toLowerCase().includes(needle));
};

/* -------------------------------------------------------------------------- */
/* Public catalogue (no auth)                                                 */
/* -------------------------------------------------------------------------- */

export async function listCategories() {
  return db.categories.map((c) => ({ ...c }));
}

export async function listPublicCourses(opts: { category?: string; format?: CourseFormat; q?: string; limit?: number } = {}) {
  const rows = db.courses
    .filter((c) => c.status === "published")
    .filter((c) => !opts.category || c.categoryId === opts.category)
    .filter((c) => !opts.format || c.format === opts.format)
    .filter((c) => matches([c.title, c.summary, userById(c.instructorId).name], opts.q))
    .sort((a, b) => b.studentsCount - a.studentsCount)
    .slice(0, opts.limit ?? 100);
  return rows.map(toCourseDto);
}

export async function publicCatalogStats() {
  const published = db.courses.filter((c) => c.status === "published");
  return {
    courses: published.length,
    instructors: db.users.filter((u) => u.role === "teacher").length,
    students: db.users.filter((u) => u.role === "student").length,
  };
}

/* -------------------------------------------------------------------------- */
/* Student                                                                    */
/* -------------------------------------------------------------------------- */

function toEnrolled(e: (typeof db.enrollments)[number]): EnrolledCourseDto | null {
  const course = db.courses.find((c) => c.id === e.courseId);
  if (!course) return null;
  const lessons = course.modules.flatMap((m) => m.lessons);
  const total = lessons.length;
  return {
    ...toCourseDto(course),
    enrollmentId: e.id,
    progress: progressOf(e.lessonsDone, total),
    lessonsDone: e.lessonsDone,
    enrolledAt: e.enrolledAt,
    completedAt: e.completedAt,
    state: stateOf(e.lessonsDone, total),
    nextLessonTitle: lessons[e.lessonsDone]?.title,
  };
}

export async function getStudentCourses(opts: { format?: CourseFormat; q?: string; status?: string; instructor?: string } = {}) {
  const user = await assertPermission("course:view-enrolled");
  return db.enrollments
    .filter((e) => e.studentId === user.id)
    .map(toEnrolled)
    .filter((c): c is EnrolledCourseDto => !!c)
    .filter((c) => !opts.format || c.format === opts.format)
    .filter((c) => !opts.status || c.state === opts.status)
    .filter((c) => !opts.instructor || c.instructor.id === opts.instructor)
    .filter((c) => matches([c.title, c.summary, c.instructor.name], opts.q))
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
}

export function summarize(courses: EnrolledCourseDto[]) {
  const completed = courses.filter((c) => c.state === "completed").length;
  return {
    enrolled: courses.length,
    inProgress: courses.filter((c) => c.state === "inProgress").length,
    completed,
    completionRate: courses.length ? Math.round((completed / courses.length) * 100) : 0,
  };
}

export interface LessonView {
  id: string;
  title: string;
  kind: LessonKind;
  durationMin: number;
  done: boolean;
  current: boolean;
  preview?: boolean;
}

export interface StudentCourseDetail {
  course: CourseDto;
  summary: string;
  progress: number;
  lessonsDone: number;
  totalLessons: number;
  enrolledAt: string;
  completedAt?: string;
  modules: Array<{ id: string; title: string; minutes: number; lessons: LessonView[] }>;
  nextLesson?: LessonView;
  sessions: Array<{ id: string; title: string; startsAt: string; durationMin: number; status: string }>;
  certificateId?: string;
}

export async function getStudentCourse(courseId: string): Promise<StudentCourseDetail> {
  const user = await assertPermission("course:view-enrolled");
  const enrollment = db.enrollments.find((e) => e.courseId === courseId && e.studentId === user.id);
  const course = db.courses.find((c) => c.id === courseId);
  if (!enrollment || !course) throw new NotFoundError();

  let index = 0;
  const modules = course.modules.map((m) => ({
    id: m.id,
    title: m.title,
    minutes: m.lessons.reduce((n, l) => n + l.durationMin, 0),
    lessons: m.lessons.map((l): LessonView => {
      const i = index++;
      return { id: l.id, title: l.title, kind: l.kind, durationMin: l.durationMin, preview: l.preview, done: i < enrollment.lessonsDone, current: i === enrollment.lessonsDone };
    }),
  }));
  const total = lessonCount(course);
  const now = Date.now();
  return {
    course: toCourseDto(course),
    summary: course.summary,
    progress: progressOf(enrollment.lessonsDone, total),
    lessonsDone: enrollment.lessonsDone,
    totalLessons: total,
    enrolledAt: enrollment.enrolledAt,
    completedAt: enrollment.completedAt,
    modules,
    nextLesson: modules.flatMap((m) => m.lessons).find((l) => l.current),
    sessions: db.sessions
      .filter((s) => s.courseId === courseId && s.status === "scheduled" && new Date(s.startsAt).getTime() > now - 3600_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4)
      .map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt, durationMin: s.durationMin, status: s.status })),
    certificateId: db.certificates.find((c) => c.courseId === courseId && c.studentId === user.id && c.status === "issued")?.id,
  };
}

export async function listSavedCourses() {
  const user = await assertPermission("course:save");
  return db.saved
    .filter((s) => s.studentId === user.id)
    .map((s) => db.courses.find((c) => c.id === s.courseId))
    .filter((c): c is Course => !!c && c.status === "published")
    .map(toCourseDto);
}

export async function getSavedIds(): Promise<string[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  return db.saved.filter((s) => s.studentId === user.id).map((s) => s.courseId);
}

export async function toggleSaved(courseId: string): Promise<boolean> {
  const user = await assertPermission("course:save");
  if (!db.courses.some((c) => c.id === courseId && c.status === "published")) throw new NotFoundError();
  const i = db.saved.findIndex((s) => s.studentId === user.id && s.courseId === courseId);
  if (i >= 0) {
    db.saved.splice(i, 1);
    return false;
  }
  db.saved.push({ studentId: user.id, courseId });
  return true;
}

export async function listMyInstructors(): Promise<PersonDto[]> {
  const courses = await getStudentCourses();
  const map = new Map(courses.map((c) => [c.instructor.id, c.instructor]));
  return [...map.values()];
}

/* -------------------------------------------------------------------------- */
/* Teacher / admin (scoped by ownership)                                      */
/* -------------------------------------------------------------------------- */

function revenueOf(courseId: string): number {
  return db.transactions.filter((t) => t.courseId === courseId && t.status === "paid").reduce((n, t) => n + t.amount, 0);
}

function toManaged(c: Course): ManagedCourseDto {
  const enr = db.enrollments.filter((e) => e.courseId === c.id);
  const total = lessonCount(c);
  return {
    ...toCourseDto(c),
    revenue: revenueOf(c.id),
    enrolledCount: Math.max(enr.length, c.studentsCount),
    completedCount: enr.filter((e) => total > 0 && e.lessonsDone >= total).length,
  };
}

/** Teachers see only their own courses; admins see everything. */
async function scopedCourses() {
  const user = await assertPermission("course:edit-own");
  const all = user.role === "admin";
  return { user, courses: db.courses.filter((c) => all || c.instructorId === user.id) };
}

export async function listManagedCourses(f: CourseFilters = {}): Promise<ManagedCourseDto[]> {
  const { courses } = await scopedCourses();
  return courses
    .filter((c) => !f.status || c.status === f.status)
    .filter((c) => !f.category || c.categoryId === f.category)
    .filter((c) => !f.format || c.format === f.format)
    .filter((c) => matches([c.title, c.summary], f.q))
    .sort((a, b) => (f.order === "oldest" ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)))
    .map(toManaged);
}

async function ownedCourse(courseId: string): Promise<Course> {
  const { user, courses } = await scopedCourses();
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) throw new NotFoundError();
  if (user.role !== "admin" && !courses.some((c) => c.id === courseId)) throw new ForbiddenError();
  return course;
}

export interface ManagedCourseDetail extends ManagedCourseDto {
  modules: Array<{ id: string; title: string; lessons: Array<{ id: string; title: string; kind: LessonKind; durationMin: number }> }>;
}

export async function getManagedCourse(courseId: string): Promise<ManagedCourseDetail> {
  const c = await ownedCourse(courseId);
  return { ...toManaged(c), modules: c.modules.map((m) => ({ id: m.id, title: m.title, lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, kind: l.kind, durationMin: l.durationMin })) })) };
}

function toRoster(e: (typeof db.enrollments)[number]): RosterEntryDto | null {
  const c = db.courses.find((x) => x.id === e.courseId);
  const s = db.users.find((u) => u.id === e.studentId);
  if (!c || !s) return null;
  const total = lessonCount(c);
  return {
    enrollmentId: e.id,
    student: { ...toPerson(s), email: s.email },
    courseId: c.id,
    courseTitle: c.title,
    lessons: total,
    lessonsDone: e.lessonsDone,
    progress: progressOf(e.lessonsDone, total),
    state: stateOf(e.lessonsDone, total),
    enrolledAt: e.enrolledAt,
  };
}

export async function listCourseRoster(courseId: string): Promise<RosterEntryDto[]> {
  await assertPermission("course:view-students");
  await ownedCourse(courseId);
  return db.enrollments
    .filter((e) => e.courseId === courseId)
    .map(toRoster)
    .filter((r): r is RosterEntryDto => !!r)
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
}

export async function listManagedEnrollments(f: { q?: string; status?: string; courseId?: string } = {}): Promise<RosterEntryDto[]> {
  await assertPermission("course:view-students");
  const { courses } = await scopedCourses();
  const ids = new Set(courses.map((c) => c.id));
  return db.enrollments
    .filter((e) => ids.has(e.courseId))
    .filter((e) => !f.courseId || e.courseId === f.courseId)
    .map(toRoster)
    .filter((r): r is RosterEntryDto => !!r)
    .filter((r) => !f.status || r.state === f.status)
    .filter((r) => matches([r.student.name, r.student.email, r.courseTitle], f.q))
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
}

export async function listManagedReviews(f: { q?: string; status?: string; rating?: number; courseId?: string } = {}): Promise<ReviewDto[]> {
  await assertPermission("review:view-own");
  const { courses } = await scopedCourses();
  const ids = new Set(courses.map((c) => c.id));
  return db.reviews
    .filter((r) => ids.has(r.courseId))
    .filter((r) => !f.courseId || r.courseId === f.courseId)
    .filter((r) => !f.status || r.status === f.status)
    .filter((r) => !f.rating || r.rating === f.rating)
    .map((r) => ({
      id: r.id,
      courseId: r.courseId,
      courseTitle: db.courses.find((c) => c.id === r.courseId)?.title ?? "",
      student: toPerson(userById(r.studentId)),
      rating: r.rating,
      title: r.title,
      text: r.text,
      status: r.status,
      createdAt: r.createdAt,
    }))
    .filter((r) => matches([r.student.name, r.title, r.text, r.courseTitle], f.q))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface NewCourseInput {
  title: string;
  summary: string;
  categoryId: string;
  format: CourseFormat;
  level: Course["level"];
  price: number;
  compareAtPrice?: number;
  modules: Array<{ title: string; lessons: Array<{ title: string; durationMin: number; kind: LessonKind }> }>;
}

export async function createCourse(input: NewCourseInput, submit: boolean): Promise<string> {
  const user = await assertPermission("course:create");
  const id = newId("c");
  const modules: Module[] = input.modules.map((m, mi) => ({
    id: `${id}-m${mi + 1}`,
    title: m.title,
    lessons: m.lessons.map((l, li) => ({ id: `${id}-m${mi + 1}-l${li + 1}`, title: l.title, kind: l.kind, durationMin: l.durationMin })),
  }));
  db.courses.unshift({
    id,
    title: input.title,
    summary: input.summary,
    categoryId: input.categoryId,
    format: input.format,
    level: input.level,
    status: submit ? "pending" : "draft",
    instructorId: user.id,
    price: input.price,
    compareAtPrice: input.compareAtPrice,
    rating: 0,
    reviewsCount: 0,
    studentsCount: 0,
    hue: Math.floor(Math.random() * 360),
    modules,
    createdAt: new Date().toISOString(),
    submittedAt: submit ? new Date().toISOString() : undefined,
  });
  return id;
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

export async function listApprovalQueue() {
  await assertPermission("course:approve");
  return db.courses
    .filter((c) => c.status === "pending")
    .sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""))
    .map((c) => ({
      ...toCourseDto(c),
      moduleCount: c.modules.length,
      modules: c.modules.map((m) => ({ id: m.id, title: m.title, lessons: m.lessons.length })),
    }));
}

export async function decideCourse(courseId: string, decision: "approve" | "reject", reason?: string) {
  await assertPermission("course:approve");
  const c = db.courses.find((x) => x.id === courseId);
  if (!c) throw new NotFoundError();
  if (decision === "approve") {
    c.status = "published";
    c.rejectionReason = undefined;
    c.badge = c.badge ?? "new";
  } else {
    c.status = "rejected";
    c.rejectionReason = reason?.trim() || undefined;
  }
}

export async function listInstructorCourses(instructorId: string) {
  return db.courses.filter((c) => c.instructorId === instructorId && c.status === "published").map(toCourseDto);
}
