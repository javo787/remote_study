import "server-only";
import { dayKey } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import type { Enrollment } from "@/server/db/schema";
import { COURSE_CARD_FIELDS, loadCategories, loadUsers, lookupFor, toCourseDto, toPerson, progressOf, type CourseCard } from "./dto";
import { myCourseDocs, myEnrollments, myLessonLog } from "./_mine";
import { countByDay, recentDayKeys, round1, round2, weeklyDelta } from "./_util";
import { instructorScope } from "./_scope";

/* -------------------------------------------------------------------------- */
/* Student overview                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The seven daily counts in the sidebar widget, and nothing else. Every page of the student area shows that widget, and it
 * used to be built from the whole overview (all courses, categories, teachers, ...) on each page load: five or six queries
 * to draw seven numbers. This one is a single indexed read of the last week.
 */
export async function getLearningTrend(): Promise<number[]> {
  const user = await assertPermission("course:view-enrolled");
  const keys = recentDayKeys(14).slice(-7);
  const { lessonLog } = await getStore();
  // The first key is a day in the student's own time zone; a day of slack on either side keeps the edge days right.
  const since = new Date(Date.now() - 9 * 86_400_000).toISOString();
  const log = await lessonLog.find({ studentId: user.id, at: { $gte: since } }, { fields: ["at"] });
  return countByDay(keys, log.map((l) => l.at));
}

export async function getStudentOverview() {
  const user = await assertPermission("course:view-enrolled");
  // Shared with the other blocks of the home page (see _mine.ts): one read of each per request.
  const [mine, log, categories, docs] = await Promise.all([myEnrollments(user.id), myLessonLog(user.id), loadCategories(), myCourseDocs(user.id)]);
  const byId = new Map(docs.map((c) => [c.id, c]));
  const rows = mine.flatMap((e) => {
    const c = byId.get(e.courseId);
    return c ? [{ e, c, total: c.lessonsCount, progress: progressOf(e.lessonsDone, c.lessonsCount) }] : [];
  });

  const lessonsDone = rows.reduce((n, r) => n + r.e.lessonsDone, 0);
  const minutes = rows.reduce((n, r) => n + r.c.modules.flatMap((m) => m.lessons).slice(0, r.e.lessonsDone).reduce((k, l) => k + l.durationMin, 0), 0);
  const keys = recentDayKeys(14);

  const bySubject = new Map<string, number>();
  for (const r of rows) {
    const name = categories.get(r.c.categoryId)?.name ?? "Other";
    bySubject.set(name, (bySubject.get(name) ?? 0) + 1);
  }
  const avg = rows.length ? Math.round(rows.reduce((n, r) => n + r.progress, 0) / rows.length) : 0;
  const titles = new Map(docs.map((c) => [c.id, c.title]));
  const lk = await lookupFor(docs);

  return {
    kpi: {
      enrolled: rows.length,
      completed: rows.filter((r) => r.total > 0 && r.e.lessonsDone >= r.total).length,
      lessonsDone,
      watchHours: round1(minutes / 60),
    },
    activity: { keys, values: countByDay(keys, log.map((l) => l.at)) },
    subjects: [...bySubject.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    progress: {
      average: avg,
      inProgress: rows.filter((r) => r.progress > 0 && r.progress < 100).length,
      finished: rows.filter((r) => r.progress >= 100).length,
    },
    recent: log.slice(0, 4).map((l) => ({ id: l.id, title: l.title, courseTitle: titles.get(l.courseId) ?? "", at: l.at, durationMin: l.durationMin })),
    continue: rows
      .filter((r) => r.progress < 100)
      .sort((a, b) => b.e.enrolledAt.localeCompare(a.e.enrolledAt))
      .slice(0, 3)
      .map((r) => ({
        course: toCourseDto(r.c, lk),
        progress: r.progress,
        lessonsDone: r.e.lessonsDone,
        total: r.total,
        next: r.c.modules.flatMap((m) => m.lessons)[r.e.lessonsDone]?.title,
      })),
    trend: countByDay(keys.slice(-7), log.map((l) => l.at)),
  };
}

/* -------------------------------------------------------------------------- */
/* Teacher                                                                    */
/* -------------------------------------------------------------------------- */

async function teacherScope() {
  const user = await assertPermission("analytics:view-own");
  const { courses: courseCol, enrollments: enrollmentCol } = await getStore();
  const scope = await instructorScope(user);
  const courses = (await courseCol.find(scope, { fields: COURSE_CARD_FIELDS })) as unknown as CourseCard[];
  const ids = courses.map((c) => c.id);
  const enrollments = ids.length
    ? ((await enrollmentCol.find({ courseId: { $in: ids } }, { fields: ["id", "courseId", "studentId", "lessonsDone", "enrolledAt"] })) as Enrollment[])
    : [];
  return { user, courses, ids, enrollments };
}

export async function getTeacherOverview() {
  const { courses, enrollments, ids } = await teacherScope();
  const { sessions } = await getStore();
  const keys = recentDayKeys(14);
  const students = new Set(enrollments.map((e) => e.studentId));
  const categories = await loadCategories();
  const courseById = new Map(courses.map((c) => [c.id, c]));

  const byCategory = new Map<string, number>();
  for (const e of enrollments) {
    const c = courseById.get(e.courseId);
    const name = (c && categories.get(c.categoryId)?.name) ?? "Other";
    byCategory.set(name, (byCategory.get(name) ?? 0) + 1);
  }

  const now = Date.now();
  const recentEnrollments = enrollments.slice().sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt)).slice(0, 5);
  const [people, upcoming] = await Promise.all([loadUsers(recentEnrollments.map((e) => e.studentId)), ids.length ? sessions.find({ courseId: { $in: ids }, status: { $in: ["scheduled", "live"] } }) : []]);
  const perCourse = new Map<string, number>();
  for (const e of enrollments) perCourse.set(e.courseId, (perCourse.get(e.courseId) ?? 0) + 1);

  return {
    kpi: {
      courses: courses.filter((c) => c.status === "published").length,
      students: students.size,
      enrolments: enrollments.length,
    },
    delta: {
      courses: weeklyDelta(courses.map((c) => c.createdAt)),
      students: weeklyDelta(enrollments.map((e) => e.enrolledAt)),
      enrolments: weeklyDelta(enrollments.map((e) => e.enrolledAt)),
    },
    activity: { keys, values: countByDay(keys, enrollments.map((e) => e.enrolledAt)) },
    categories: [...byCategory.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    recent: recentEnrollments.flatMap((e) => {
      const s = people.get(e.studentId);
      return s ? [{ id: e.id, student: toPerson(s), courseTitle: courseById.get(e.courseId)?.title ?? "", at: e.enrolledAt }] : [];
    }),
    top: courses
      .filter((c) => c.status === "published")
      .map((c) => ({ id: c.id, title: c.title, count: Math.max(c.studentsCount, perCourse.get(c.id) ?? 0), hue: c.hue }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    upcoming: upcoming
      .filter((s) => new Date(s.startsAt).getTime() > now - 30 * 60_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4)
      .map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt, durationMin: s.durationMin, courseTitle: courseById.get(s.courseId)?.title ?? "" })),
  };
}

export async function getTeacherAnalytics() {
  const { courses, enrollments } = await teacherScope();
  const keys = recentDayKeys(14);
  const buckets = { notStarted: 0, early: 0, late: 0, done: 0 };
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const perCourse = courses
    .filter((c) => c.status === "published")
    .map((c) => {
      const enr = enrollments.filter((e) => e.courseId === c.id);
      const total = c.lessonsCount;
      const done = enr.filter((e) => total > 0 && e.lessonsDone >= total).length;
      return { id: c.id, title: c.title, enrolments: enr.length, completion: enr.length ? Math.round((done / enr.length) * 100) : 0, rating: c.rating };
    })
    .sort((a, b) => b.enrolments - a.enrolments);

  for (const e of enrollments) {
    const c = courseById.get(e.courseId);
    const pct = progressOf(e.lessonsDone, c?.lessonsCount ?? 0);
    if (pct >= 100) buckets.done++;
    else if (pct >= 50) buckets.late++;
    else if (pct > 0) buckets.early++;
    else buckets.notStarted++;
  }
  const rated = courses.filter((c) => c.rating > 0);
  return {
    kpi: {
      students: new Set(enrollments.filter((e) => e.lessonsDone > 0).map((e) => e.studentId)).size,
      completion: enrollments.length ? Math.round((buckets.done / enrollments.length) * 100) : 0,
      rating: rated.length ? round1(rated.reduce((n, c) => n + c.rating, 0) / rated.length) : 0,
    },
    enrolments: { keys, values: countByDay(keys, enrollments.map((e) => e.enrolledAt)) },
    buckets,
    perCourse,
  };
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

export async function getAdminOverview() {
  await assertPermission("analytics:view-all");
  const { users, courses, transactions } = await getStore();
  const keys = recentDayKeys(14);
  const cutoff = Date.now() - 30 * 86400_000;

  const [joined, published, pendingCount, queueDocs, newest, paid] = await Promise.all([
    users.find({}, { fields: ["joinedAt"] }),
    courses.find({ status: "published" }, { fields: ["createdAt"] }),
    courses.count({ status: "pending" }),
    courses.find({ status: "pending" }, { fields: ["id", "title", "instructorId", "submittedAt", "createdAt"], sort: { submittedAt: 1 }, limit: 5 }),
    users.find({}, { fields: ["id", "name", "hue", "headline", "role", "joinedAt"], sort: { joinedAt: -1 }, limit: 5 }),
    transactions.find({ status: "paid" }, { fields: ["courseId", "amount", "createdAt"] }),
  ]);
  const paid30 = paid.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
  const byCourse = new Map<string, number>();
  for (const t of paid30) byCourse.set(t.courseId, (byCourse.get(t.courseId) ?? 0) + t.amount);
  const top = [...byCourse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const [topDocs, instructors] = await Promise.all([
    top.length ? courses.find({ id: { $in: top.map(([id]) => id) } }, { fields: ["id", "title", "hue"] }) : [],
    loadUsers(queueDocs.map((c) => c.instructorId)),
  ]);
  const topById = new Map(topDocs.map((c) => [c.id, c]));

  return {
    kpi: {
      users: joined.length,
      courses: published.length,
      revenue: round2(paid30.reduce((n, t) => n + t.amount, 0)),
      pending: pendingCount,
    },
    delta: {
      users: weeklyDelta(joined.map((u) => u.joinedAt)),
      courses: weeklyDelta(published.map((c) => c.createdAt)),
      revenue: weeklyDelta(paid30.map((t) => t.createdAt)),
    },
    signups: { keys, values: countByDay(keys, joined.map((u) => u.joinedAt)) },
    queue: queueDocs.flatMap((c) => {
      const i = instructors.get(c.instructorId);
      return i ? [{ id: c.id, title: c.title, instructor: toPerson(i), submittedAt: c.submittedAt ?? c.createdAt }] : [];
    }),
    newest: newest.map((u) => ({ ...toPerson(u), role: u.role, joinedAt: u.joinedAt })),
    topCourses: top.map(([id, amount]) => ({ id, title: topById.get(id)?.title ?? "", amount: round2(amount), hue: topById.get(id)?.hue ?? 20 })),
    today: dayKey(new Date()),
  };
}
