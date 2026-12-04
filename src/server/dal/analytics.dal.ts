import "server-only";
import { dayKey } from "@/lib/date";
import { assertPermission } from "@/server/auth";
import { db } from "@/server/db";
import { lessonCount } from "@/server/db/schema";
import { toCourseDto, toPerson, userById, progressOf } from "./dto";
import { countByDay, recentDayKeys, round1, round2, sumByDay, weeklyDelta } from "./_util";
import { INSTRUCTOR_SHARE } from "./finance.dal";

/* -------------------------------------------------------------------------- */
/* Student overview                                                           */
/* -------------------------------------------------------------------------- */

export async function getStudentOverview() {
  const user = await assertPermission("course:view-enrolled");
  const enrollments = db.enrollments.filter((e) => e.studentId === user.id);
  const rows = enrollments.map((e) => {
    const c = db.courses.find((x) => x.id === e.courseId)!;
    const total = lessonCount(c);
    return { e, c, total, progress: progressOf(e.lessonsDone, total) };
  });

  const lessonsDone = rows.reduce((n, r) => n + r.e.lessonsDone, 0);
  const minutes = rows.reduce((n, r) => n + r.c.modules.flatMap((m) => m.lessons).slice(0, r.e.lessonsDone).reduce((k, l) => k + l.durationMin, 0), 0);
  const keys = recentDayKeys(14);
  const log = db.lessonLog.filter((l) => l.studentId === user.id);

  const bySubject = new Map<string, number>();
  for (const r of rows) {
    const name = db.categories.find((c) => c.id === r.c.categoryId)?.name ?? "Other";
    bySubject.set(name, (bySubject.get(name) ?? 0) + 1);
  }

  const avg = rows.length ? Math.round(rows.reduce((n, r) => n + r.progress, 0) / rows.length) : 0;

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
    recent: log.slice(0, 4).map((l) => ({
      id: l.id,
      title: l.title,
      courseTitle: db.courses.find((c) => c.id === l.courseId)?.title ?? "",
      at: l.at,
      durationMin: l.durationMin,
    })),
    continue: rows
      .filter((r) => r.progress < 100)
      .sort((a, b) => b.e.enrolledAt.localeCompare(a.e.enrolledAt))
      .slice(0, 3)
      .map((r) => ({
        course: toCourseDto(r.c),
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
  const all = user.role === "admin";
  const courses = db.courses.filter((c) => all || c.instructorId === user.id);
  const ids = new Set(courses.map((c) => c.id));
  const enrollments = db.enrollments.filter((e) => ids.has(e.courseId));
  const paid = db.transactions.filter((t) => ids.has(t.courseId) && t.status === "paid");
  return { user, courses, ids, enrollments, paid };
}

export async function getTeacherOverview() {
  const { courses, enrollments, paid, ids } = await teacherScope();
  const keys = recentDayKeys(14);
  const students = new Set(enrollments.map((e) => e.studentId));
  const revenue = round2(paid.reduce((n, t) => n + t.amount, 0) * INSTRUCTOR_SHARE);

  const byCategory = new Map<string, number>();
  for (const e of enrollments) {
    const c = db.courses.find((x) => x.id === e.courseId)!;
    const name = db.categories.find((x) => x.id === c.categoryId)?.name ?? "Other";
    byCategory.set(name, (byCategory.get(name) ?? 0) + 1);
  }

  const now = Date.now();
  return {
    kpi: {
      courses: courses.filter((c) => c.status === "published").length,
      students: students.size,
      revenue,
      enrolments: enrollments.length,
    },
    delta: {
      courses: weeklyDelta(courses.map((c) => c.createdAt)),
      students: weeklyDelta(enrollments.map((e) => e.enrolledAt)),
      revenue: weeklyDelta(paid.map((t) => t.createdAt)),
      enrolments: weeklyDelta(enrollments.map((e) => e.enrolledAt)),
    },
    activity: { keys, values: countByDay(keys, enrollments.map((e) => e.enrolledAt)) },
    categories: [...byCategory.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    recent: enrollments
      .slice()
      .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt))
      .slice(0, 5)
      .map((e) => ({ id: e.id, student: toPerson(userById(e.studentId)), courseTitle: db.courses.find((c) => c.id === e.courseId)?.title ?? "", at: e.enrolledAt })),
    top: courses
      .filter((c) => c.status === "published")
      .map((c) => ({ id: c.id, title: c.title, count: Math.max(c.studentsCount, enrollments.filter((e) => e.courseId === c.id).length), hue: c.hue }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    upcoming: db.sessions
      .filter((s) => ids.has(s.courseId) && s.status === "scheduled" && new Date(s.startsAt).getTime() > now - 30 * 60_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4)
      .map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt, durationMin: s.durationMin, courseTitle: db.courses.find((c) => c.id === s.courseId)?.title ?? "" })),
  };
}

export async function getTeacherAnalytics() {
  const { courses, enrollments, paid } = await teacherScope();
  const keys = recentDayKeys(14);
  const buckets = { notStarted: 0, early: 0, late: 0, done: 0 };
  const perCourse = courses
    .filter((c) => c.status === "published")
    .map((c) => {
      const enr = enrollments.filter((e) => e.courseId === c.id);
      const total = lessonCount(c);
      const done = enr.filter((e) => total > 0 && e.lessonsDone >= total).length;
      return { id: c.id, title: c.title, enrolments: enr.length, completion: enr.length ? Math.round((done / enr.length) * 100) : 0, rating: c.rating, revenue: round2(paid.filter((t) => t.courseId === c.id).reduce((n, t) => n + t.amount, 0) * INSTRUCTOR_SHARE) };
    })
    .sort((a, b) => b.enrolments - a.enrolments);

  for (const e of enrollments) {
    const c = db.courses.find((x) => x.id === e.courseId)!;
    const pct = progressOf(e.lessonsDone, lessonCount(c));
    if (pct >= 100) buckets.done++;
    else if (pct >= 50) buckets.late++;
    else if (pct > 0) buckets.early++;
    else buckets.notStarted++;
  }
  const rated = courses.filter((c) => c.rating > 0);
  return {
    kpi: {
      revenue: round2(paid.reduce((n, t) => n + t.amount, 0) * INSTRUCTOR_SHARE),
      students: new Set(enrollments.filter((e) => e.lessonsDone > 0).map((e) => e.studentId)).size,
      completion: enrollments.length ? Math.round((buckets.done / enrollments.length) * 100) : 0,
      rating: rated.length ? round1(rated.reduce((n, c) => n + c.rating, 0) / rated.length) : 0,
    },
    enrolments: { keys, values: countByDay(keys, enrollments.map((e) => e.enrolledAt)) },
    revenue: { keys, values: sumByDay(keys, paid.map((t) => ({ at: t.createdAt, value: t.amount * INSTRUCTOR_SHARE }))).map(round2) },
    buckets,
    perCourse,
  };
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

export async function getAdminOverview() {
  await assertPermission("analytics:view-all");
  const keys = recentDayKeys(14);
  const cutoff = Date.now() - 30 * 86400_000;
  const paid30 = db.transactions.filter((t) => t.status === "paid" && new Date(t.createdAt).getTime() >= cutoff);
  const byCourse = new Map<string, number>();
  for (const t of paid30) byCourse.set(t.courseId, (byCourse.get(t.courseId) ?? 0) + t.amount);

  return {
    kpi: {
      users: db.users.length,
      courses: db.courses.filter((c) => c.status === "published").length,
      revenue: round2(paid30.reduce((n, t) => n + t.amount, 0)),
      pending: db.courses.filter((c) => c.status === "pending").length,
    },
    delta: {
      users: weeklyDelta(db.users.map((u) => u.joinedAt)),
      courses: weeklyDelta(db.courses.filter((c) => c.status === "published").map((c) => c.createdAt)),
      revenue: weeklyDelta(paid30.map((t) => t.createdAt)),
    },
    signups: { keys, values: countByDay(keys, db.users.map((u) => u.joinedAt)) },
    queue: db.courses
      .filter((c) => c.status === "pending")
      .slice(0, 5)
      .map((c) => ({ id: c.id, title: c.title, instructor: toPerson(userById(c.instructorId)), submittedAt: c.submittedAt ?? c.createdAt })),
    newest: db.users
      .slice()
      .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
      .slice(0, 5)
      .map((u) => ({ ...toPerson(u), role: u.role, joinedAt: u.joinedAt })),
    topCourses: [...byCourse.entries()]
      .map(([id, amount]) => ({ id, title: db.courses.find((c) => c.id === id)?.title ?? "", amount: round2(amount), hue: db.courses.find((c) => c.id === id)?.hue ?? 20 }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5),
    today: dayKey(new Date()),
  };
}
