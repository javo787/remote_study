import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { cached, invalidate } from "@/server/cache";
import { getStore, newId, patch } from "@/server/db";
import type { Course, CourseRecord, CourseFormat, CourseStatus, Enrollment, LessonKind, Module } from "@/server/db/schema";
import { courseMinutes, lessonCount } from "@/server/db/schema";
import { notifyUsers } from "@/server/notify";
import { lessonReadyAt, waitMinutes } from "@/lib/pace";
import { ForbiddenError, NotFoundError, ProgressError } from "@/server/errors";
import { attendanceByStudent, attendanceOf, type StudentAttendanceDto } from "./attendance.dal";
import { LISTED_INSTRUCTORS, NOT_RESOLD, canManageInstructor, instructorScope } from "./_scope";
import { myCourseDocs, myEnrollments } from "./_mine";
import { COURSE_CARD_FIELDS, loadUsers, lookupFor, toCourseDto, toPerson, progressOf, type CourseCard, type CourseDto, type PersonDto } from "./dto";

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
  /** A group a senior teacher resold from another course. */
  resale?: boolean;
  /** The price of a resold group belongs to the senior teacher and the group: the teacher who teaches it does not see it. */
  priceHidden?: boolean;
}

export interface RosterEntryDto {
  enrollmentId: string;
  /** `email` is for admins only: a teacher knows a student by name and class, and these are school children. */
  student: PersonDto & { email?: string };
  courseId: string;
  courseTitle: string;
  lessons: number;
  lessonsDone: number;
  progress: number;
  state: "completed" | "inProgress" | "notStarted";
  enrolledAt: string;
  /** Lessons attended / lessons marked in the class register. Only on the roster of one course. */
  /** In the room / lessons that count, and the percentage (a late arrival is half a lesson, an excused lesson is left out). */
  attendance?: { present: number; marked: number; rate: number };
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
/* Loading helpers                                                            */
/* -------------------------------------------------------------------------- */

/** Course cards (no `modules`) matching a Mongo filter. */
async function cardsWhere(filter: Record<string, unknown>, sort?: Record<string, 1 | -1>): Promise<CourseCard[]> {
  const { courses } = await getStore();
  return (await courses.find(filter, { fields: COURSE_CARD_FIELDS, sort })) as unknown as CourseCard[];
}

/** Cards → DTOs with instructor/category resolved in two extra queries for the whole batch. */
async function toDtos(cards: CourseCard[]): Promise<CourseDto[]> {
  const lk = await lookupFor(cards);
  return cards.map((c) => toCourseDto(c, lk));
}

const fullCourse = async (id: string) => (await getStore()).courses.findOne({ id });

/* -------------------------------------------------------------------------- */
/* Public catalogue (no auth)                                                 */
/* -------------------------------------------------------------------------- */

export async function listCategories() {
  return cached("public:categories", 300, async () => (await getStore()).categories.find());
}

export async function listPublicCourses(opts: { category?: string; format?: CourseFormat; q?: string; limit?: number } = {}) {
  return cached(`public:courses:${JSON.stringify(opts)}`, 60, () => loadPublicCourses(opts));
}

async function loadPublicCourses(opts: { category?: string; format?: CourseFormat; q?: string; limit?: number }) {
  const cards = await cardsWhere({ status: "published", ...NOT_RESOLD, ...(opts.category ? { categoryId: opts.category } : {}), ...(opts.format ? { format: opts.format } : {}) }, { studentsCount: -1 });
  const lk = await lookupFor(cards);
  return cards
    .filter((c) => matches([c.title, c.summary, lk.users.get(c.instructorId)?.name ?? ""], opts.q))
    .slice(0, opts.limit ?? 100)
    .map((c) => toCourseDto(c, lk));
}

export interface PublicCourseDto extends CourseDto {
  modules: Array<{ id: string; title: string; lessons: Array<{ id: string; title: string; kind: LessonKind; durationMin: number }> }>;
}

/**
 * A published course as anyone may see it, the programme by names only: video ids, mentors and everything about the
 * students stay out. Not cached: the id comes from the address, and caching every guess would only fill memory.
 */
export async function getPublicCourse(id: string): Promise<PublicCourseDto | null> {
  const { courses } = await getStore();
  const course = await courses.findOne({ id, status: "published", ...NOT_RESOLD });
  if (!course) return null;
  return {
    ...toCourseDto(course, await lookupFor([course])),
    modules: course.modules.map((m) => ({
      id: m.id,
      title: m.title,
      lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, kind: l.kind, durationMin: l.durationMin })),
    })),
  };
}

export async function publicCatalogStats() {
  return cached("public:stats", 60, async () => {
    const { courses, users } = await getStore();
    const [c, instructors, students] = await Promise.all([courses.count({ status: "published", ...NOT_RESOLD }), users.count(LISTED_INSTRUCTORS), users.count({ role: "student" })]);
    return { courses: c, instructors, students };
  });
}

/* -------------------------------------------------------------------------- */
/* Student                                                                    */
/* -------------------------------------------------------------------------- */

function toEnrolled(e: Enrollment, course: CourseRecord, dto: CourseDto): EnrolledCourseDto {
  const lessons = course.modules.flatMap((m) => m.lessons);
  const total = course.lessonsCount;
  return {
    ...dto,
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
  const mine = await myEnrollments(user.id);
  if (!mine.length) return [];
  // Full documents here: the "next lesson" title needs the lesson list of the student's own courses.
  const docs = await myCourseDocs(user.id);
  const lk = await lookupFor(docs);
  const byId = new Map(docs.map((c) => [c.id, c]));
  return mine
    .flatMap((e) => {
      const c = byId.get(e.courseId);
      return c ? [toEnrolled(e, c, toCourseDto(c, lk))] : [];
    })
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
  youtubeId?: string;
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
  /** Minutes before "done" can be pressed for the next lesson (it must take about as long as the lesson). */
  nextLessonWaitMin: number;
  sessions: Array<{ id: string; title: string; startsAt: string; durationMin: number; status: string }>;
  /** What the mentor in the room has marked for this student. */
  attendance: StudentAttendanceDto;
  certificateId?: string;
}

export async function getStudentCourse(courseId: string): Promise<StudentCourseDetail> {
  const user = await assertPermission("course:view-enrolled");
  const { enrollments, sessions: sessionCol, certificates } = await getStore();
  // Two direct reads: this page needs one course, and nothing else in the request shares the student's whole list.
  const [enrollment, course] = await Promise.all([enrollments.findOne({ courseId, studentId: user.id }), fullCourse(courseId)]);
  if (!enrollment || !course) throw new NotFoundError();

  let index = 0;
  const modules = course.modules.map((m) => ({
    id: m.id,
    title: m.title,
    minutes: m.lessons.reduce((n, l) => n + l.durationMin, 0),
    lessons: m.lessons.map((l): LessonView => {
      const i = index++;
      return { id: l.id, title: l.title, kind: l.kind, durationMin: l.durationMin, preview: l.preview, youtubeId: l.youtubeId, done: i < enrollment.lessonsDone, current: i === enrollment.lessonsDone };
    }),
  }));
  const total = course.lessonsCount;
  const now = Date.now();
  const [upcoming, cert, lk, register] = await Promise.all([
    // A lesson the mentor has already started ("live") is still on the list: that is exactly when students look for it.
    sessionCol.find({ courseId, status: { $in: ["scheduled", "live"] } }),
    certificates.findOne({ courseId, studentId: user.id, status: "issued" }, { fields: ["id"] }),
    lookupFor([course]),
    attendanceOf(user.id, courseId),
  ]);
  return {
    course: toCourseDto(course, lk),
    summary: course.summary,
    progress: progressOf(enrollment.lessonsDone, total),
    lessonsDone: enrollment.lessonsDone,
    totalLessons: total,
    enrolledAt: enrollment.enrolledAt,
    completedAt: enrollment.completedAt,
    modules,
    nextLesson: modules.flatMap((m) => m.lessons).find((l) => l.current),
    nextLessonWaitMin: await waitForNext(user.id, enrollment, modules.flatMap((m) => m.lessons).find((l) => l.current), now),
    sessions: upcoming
      .filter((s) => new Date(s.startsAt).getTime() > now - 3600_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4)
      .map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt, durationMin: s.durationMin, status: s.status })),
    attendance: register,
    certificateId: cert?.id,
  };
}

export async function listSavedCourses() {
  const user = await assertPermission("course:save");
  const { saved } = await getStore();
  const ids = (await saved.find({ studentId: user.id }, { fields: ["courseId"] })).map((s) => s.courseId);
  if (!ids.length) return [];
  return toDtos(await cardsWhere({ id: { $in: ids }, status: "published" }));
}

export async function getSavedIds(): Promise<string[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const { saved } = await getStore();
  return (await saved.find({ studentId: user.id }, { fields: ["courseId"] })).map((s) => s.courseId);
}

export async function toggleSaved(courseId: string): Promise<boolean> {
  const user = await assertPermission("course:save");
  const { courses, saved } = await getStore();
  if (!(await courses.count({ id: courseId, status: "published" }))) throw new NotFoundError();
  if (await saved.remove({ studentId: user.id, courseId })) return false;
  await saved.insert({ studentId: user.id, courseId });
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

/** Revenue / enrolment / completion counters for a batch of courses (two queries, tiny projections). */
async function statsFor(cards: CourseCard[]) {
  const ids = cards.map((c) => c.id);
  const { enrollments, transactions } = await getStore();
  const [enr, paid] = ids.length
    ? await Promise.all([
        enrollments.find({ courseId: { $in: ids } }, { fields: ["courseId", "lessonsDone"] }),
        transactions.find({ courseId: { $in: ids }, status: "paid" }, { fields: ["courseId", "amount"] }),
      ])
    : [[], []];
  const revenue = new Map<string, number>();
  for (const t of paid) revenue.set(t.courseId, (revenue.get(t.courseId) ?? 0) + t.amount);
  const enrolled = new Map<string, number>();
  const completed = new Map<string, number>();
  const total = new Map(cards.map((c) => [c.id, c.lessonsCount]));
  for (const e of enr) {
    enrolled.set(e.courseId, (enrolled.get(e.courseId) ?? 0) + 1);
    const t = total.get(e.courseId) ?? 0;
    if (t > 0 && e.lessonsDone >= t) completed.set(e.courseId, (completed.get(e.courseId) ?? 0) + 1);
  }
  return (c: CourseCard) => ({ revenue: revenue.get(c.id) ?? 0, enrolledCount: Math.max(enrolled.get(c.id) ?? 0, c.studentsCount), completedCount: completed.get(c.id) ?? 0 });
}

async function toManagedList(cards: CourseCard[]): Promise<ManagedCourseDto[]> {
  const [dtos, stat, viewer] = await Promise.all([toDtos(cards), statsFor(cards), getCurrentUser()]);
  return cards.map((c, i) => {
    const hidden = !!c.resellerId && viewer?.role !== "admin" && viewer?.id !== c.resellerId;
    return {
      ...dtos[i]!,
      ...(hidden ? { price: 0, compareAtPrice: undefined, priceHidden: true } : {}),
      ...stat(c),
      ...(c.resaleOf ? { resale: true } : {}),
    };
  });
}

/** Teachers see only their own courses, a senior teacher also his team's; admins see everything. */
async function scopedCourses() {
  const user = await assertPermission("course:edit-own");
  return { user, scope: await instructorScope(user) };
}

export async function listManagedCourses(f: CourseFilters = {}): Promise<ManagedCourseDto[]> {
  const { scope } = await scopedCourses();
  const cards = await cardsWhere(
    { ...scope, ...(f.status ? { status: f.status } : {}), ...(f.category ? { categoryId: f.category } : {}), ...(f.format ? { format: f.format } : {}) },
    { createdAt: f.order === "oldest" ? 1 : -1 },
  );
  return toManagedList(cards.filter((c) => matches([c.title, c.summary], f.q)));
}

async function ownedCourse(courseId: string): Promise<CourseRecord> {
  const { user } = await scopedCourses();
  const course = await fullCourse(courseId);
  if (!course) throw new NotFoundError();
  if (!(await canManageInstructor(user, course.instructorId))) throw new ForbiddenError();
  return course;
}

export async function setCourseCover(courseId: string, url: string) {
  await ownedCourse(courseId);
  const { courses } = await getStore();
  await courses.update({ id: courseId }, patch({ cover: url }));
  await invalidate("public:");
}

export interface ManagedCourseDetail extends ManagedCourseDto {
  modules: Array<{ id: string; title: string; lessons: Array<{ id: string; title: string; kind: LessonKind; durationMin: number }> }>;
}

export async function getManagedCourse(courseId: string): Promise<ManagedCourseDetail> {
  const c = await ownedCourse(courseId);
  const [managed] = await toManagedList([c]);
  return { ...managed!, modules: c.modules.map((m) => ({ id: m.id, title: m.title, lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, kind: l.kind, durationMin: l.durationMin })) })) };
}

/** Enrolments → roster rows (students and courses resolved with `$in` lookups). */
async function toRosters(enrollments: Enrollment[], showEmail: boolean): Promise<RosterEntryDto[]> {
  if (!enrollments.length) return [];
  const cards = await cardsWhere({ id: { $in: [...new Set(enrollments.map((e) => e.courseId))] } });
  const courses = new Map(cards.map((c) => [c.id, c]));
  const students = await loadUsers(enrollments.map((e) => e.studentId));
  return enrollments.flatMap((e) => {
    const c = courses.get(e.courseId);
    const s = students.get(e.studentId);
    if (!c || !s) return [];
    return [{
      enrollmentId: e.id,
      student: { ...toPerson(s), ...(showEmail ? { email: s.email } : {}) },
      courseId: c.id,
      courseTitle: c.title,
      lessons: c.lessonsCount,
      lessonsDone: e.lessonsDone,
      progress: progressOf(e.lessonsDone, c.lessonsCount),
      state: stateOf(e.lessonsDone, c.lessonsCount),
      enrolledAt: e.enrolledAt,
    }];
  });
}

export async function listCourseRoster(courseId: string): Promise<RosterEntryDto[]> {
  const user = await assertPermission("course:view-students");
  await ownedCourse(courseId);
  const { enrollments } = await getStore();
  const [rows, register] = await Promise.all([toRosters(await enrollments.find({ courseId }), user.role === "admin"), attendanceByStudent(courseId)]);
  return rows
    .map((r) => ({ ...r, attendance: register.get(r.student.id) ?? { present: 0, marked: 0, rate: 0 } }))
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
}

/** Ids of the courses the current user may manage, optionally narrowed to one course. */
async function scopedCourseIds(only?: string): Promise<string[]> {
  const { scope } = await scopedCourses();
  const { courses } = await getStore();
  const ids = (await courses.find(scope, { fields: ["id"] })).map((c) => c.id);
  return only ? ids.filter((id) => id === only) : ids;
}

export async function listManagedEnrollments(f: { q?: string; status?: string; courseId?: string } = {}): Promise<RosterEntryDto[]> {
  const user = await assertPermission("course:view-students");
  const ids = await scopedCourseIds(f.courseId);
  if (!ids.length) return [];
  const { enrollments } = await getStore();
  return (await toRosters(await enrollments.find({ courseId: { $in: ids } }), user.role === "admin"))
    .filter((r) => !f.status || r.state === f.status)
    .filter((r) => matches([r.student.name, r.student.email ?? "", r.courseTitle], f.q))
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
}

export async function listManagedReviews(f: { q?: string; status?: string; rating?: number; courseId?: string } = {}): Promise<ReviewDto[]> {
  await assertPermission("review:view-own");
  const ids = await scopedCourseIds(f.courseId);
  if (!ids.length) return [];
  const { reviews } = await getStore();
  const rows = await reviews.find({ courseId: { $in: ids }, ...(f.status ? { status: f.status } : {}), ...(f.rating ? { rating: f.rating } : {}) });
  const [cards, students] = await Promise.all([cardsWhere({ id: { $in: [...new Set(rows.map((r) => r.courseId))] } }), loadUsers(rows.map((r) => r.studentId))]);
  const titles = new Map(cards.map((c) => [c.id, c.title]));
  return rows
    .flatMap((r) => {
      const s = students.get(r.studentId);
      return s
        ? [{ id: r.id, courseId: r.courseId, courseTitle: titles.get(r.courseId) ?? "", student: toPerson(s), rating: r.rating, title: r.title, text: r.text, status: r.status, createdAt: r.createdAt }]
        : [];
    })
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
  modules: Array<{ title: string; lessons: Array<{ title: string; durationMin: number; kind: LessonKind; video?: string }> }>;
}

export async function createCourse(input: NewCourseInput, submit: boolean): Promise<string> {
  const user = await assertPermission("course:create");
  const { courses } = await getStore();
  const id = newId("c");
  const modules: Module[] = input.modules.map((m, mi) => ({
    id: `${id}-m${mi + 1}`,
    title: m.title,
    lessons: m.lessons.map((l, li) => ({ id: `${id}-m${mi + 1}-l${li + 1}`, title: l.title, kind: l.kind, durationMin: l.durationMin, youtubeId: l.kind === "video" ? l.video : undefined })),
  }));
  const now = new Date().toISOString();
  await courses.insert({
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
    lessonsCount: lessonCount({ modules }),
    minutes: courseMinutes({ modules }),
    createdAt: now,
    submittedAt: submit ? now : undefined,
  });
  return id;
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

export async function listApprovalQueue() {
  await assertPermission("course:approve");
  const { courses } = await getStore();
  const pending = await courses.find({ status: "pending" }, { sort: { submittedAt: 1 } });
  const lk = await lookupFor(pending);
  return pending.map((c) => ({
    ...toCourseDto(c, lk),
    moduleCount: c.modules.length,
    modules: c.modules.map((m) => ({ id: m.id, title: m.title, lessons: m.lessons.length })),
  }));
}

export async function decideCourse(courseId: string, decision: "approve" | "reject", reason?: string) {
  await assertPermission("course:approve");
  const { courses } = await getStore();
  const c = await courses.findOne({ id: courseId }, { fields: ["id", "badge", "title", "instructorId"] });
  if (!c) throw new NotFoundError();
  await courses.update(
    { id: courseId },
    decision === "approve"
      ? patch({ status: "published", rejectionReason: undefined, badge: c.badge ?? "new" })
      : patch({ status: "rejected", rejectionReason: reason?.trim() || undefined }),
  );
  await invalidate("public:");
  notifyUsers([c.instructorId], { kind: decision === "approve" ? "course-approved" : "course-rejected", params: { course: c.title }, url: "/teacher/courses" });
}

export async function listInstructorCourses(instructorId: string) {
  return toDtos(await cardsWhere({ instructorId, status: "published" }));
}

/* -------------------------------------------------------------------------- */
/* Progress                                                                    */
/* -------------------------------------------------------------------------- */

/** How long a finished lesson stays in the learning log behind the streak and the calendar. */
const LESSON_LOG_DAYS = 180;

export interface LessonProgress {
  lessonsDone: number;
  total: number;
  completed: boolean;
}

/** When the lesson the student is on became the current one: their last finished lesson in this course, or the day they joined. */
async function currentSince(studentId: string, enrollment: Pick<Enrollment, "courseId" | "enrolledAt">): Promise<string> {
  const { lessonLog } = await getStore();
  const last = (await lessonLog.find({ studentId, courseId: enrollment.courseId }, { fields: ["at"] })).map((l) => l.at).sort().at(-1);
  return last && last > enrollment.enrolledAt ? last : enrollment.enrolledAt;
}

/** Minutes until the student may mark their current lesson done (0 when they already may). */
async function waitForNext(studentId: string, enrollment: Pick<Enrollment, "courseId" | "enrolledAt">, lesson: { durationMin: number } | undefined, now: number): Promise<number> {
  if (!lesson) return 0;
  return waitMinutes(lessonReadyAt(await currentSince(studentId, enrollment), lesson.durationMin), now);
}

/**
 * The student finishes the lesson they are on. Lessons go in order (the page already marks one as "current"), so
 * skipping ahead is refused and a second tap on the same lesson changes nothing. Finishing the last one stamps the
 * enrolment as completed. Every finished lesson is also written to the learning log (streak, calendar).
 *
 * A tap is self-reported, like Moodle's manual completion: the evidence of results is the graded tests and
 * assignments and the attendance, not this counter.
 */
export async function completeLesson(courseId: string, lessonId: string, now = new Date()): Promise<LessonProgress> {
  const user = await assertPermission("course:view-enrolled");
  if (user.role !== "student") throw new ForbiddenError();
  const { enrollments, lessonLog } = await getStore();
  const [enrollment, course] = await Promise.all([enrollments.findOne({ courseId, studentId: user.id }), fullCourse(courseId)]);
  if (!enrollment || !course) throw new NotFoundError();

  const lessons = course.modules.flatMap((m) => m.lessons);
  const total = lessons.length;
  const at = lessons.findIndex((l) => l.id === lessonId);
  if (at < 0) throw new NotFoundError();
  const state = (done: number): LessonProgress => ({ lessonsDone: done, total, completed: done >= total });
  if (at < enrollment.lessonsDone) return state(enrollment.lessonsDone); // already done: a second tap is harmless
  if (at > enrollment.lessonsDone) throw new ForbiddenError("order");

  const lesson = lessons[at]!;
  // "Done" must take about as long as the lesson (see lib/pace): the clock runs from when this lesson became the current one.
  const since = await currentSince(user.id, enrollment);
  if (now.getTime() < lessonReadyAt(since, lesson.durationMin)) throw new ProgressError("tooFast");
  const done = enrollment.lessonsDone + 1;
  // The filter on `lessonsDone` makes two taps at once count once: the loser matches nothing.
  const won = await enrollments.update(
    { id: enrollment.id, lessonsDone: enrollment.lessonsDone },
    patch({ lessonsDone: done, lastLessonId: lesson.id, ...(done >= total ? { completedAt: now.toISOString() } : {}) }),
  );
  if (!won) return state((await enrollments.findOne({ id: enrollment.id }, { fields: ["lessonsDone"] }))?.lessonsDone ?? done);
  await lessonLog.insert({
    id: newId("ll"),
    studentId: user.id,
    courseId,
    lessonId: lesson.id,
    title: lesson.title,
    at: now.toISOString(),
    durationMin: lesson.durationMin,
    expireAt: new Date(now.getTime() + LESSON_LOG_DAYS * 86_400_000),
  });
  return state(done);
}
