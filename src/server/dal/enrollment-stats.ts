import "server-only";
import { createHash } from "node:crypto";
import { cached } from "@/server/cache";
import { getStore } from "@/server/db";

/**
 * Days of enrolments kept for the 14-day chart and the week-on-week change. The chart's days are calendar days in
 * APP_TZ, so the oldest one can start up to a day before "now − 13 days"; the extra day keeps its first bar whole.
 */
const RECENT_DAYS = 15;

/** How long the heavy counts are reused. A headline number that is a minute old is invisible; recounting on every page view is not free. */
export const ENROLLMENT_TOTALS_TTL_SECONDS = 60;
/** Cache key prefix of the counts, for `invalidate()` in tests or after a bulk import. */
export const ENROLLMENT_TOTALS_CACHE = "enrol-totals:";

export interface NewestEnrollment {
  id: string;
  courseId: string;
  studentId: string;
  enrolledAt: string;
}

export interface EnrollmentStats {
  /** Every enrolment in the given courses (may be up to a minute old). */
  total: number;
  /** Different students among them: someone in two courses counts once (may be up to a minute old). */
  students: number;
  /** Enrolments per course id; a course nobody joined is absent (may be up to a minute old). */
  perCourse: Map<string, number>;
  /** When each enrolment of the last {@link RECENT_DAYS} days happened — what the chart and the weekly change need. Always current. */
  recentAt: string[];
  /** The newest few, newest first. Always current. */
  newest: NewestEnrollment[];
}

/** JSON-safe on purpose: the cache stores text, and a `Map` would come back empty. */
interface Totals {
  total: number;
  students: number;
  perCourse: Array<[string, number]>;
}

/** Counting is work the database does over every enrolment of the courses, but it returns a handful of rows. */
async function countTotals(courseIds: readonly string[]): Promise<Totals> {
  const { enrollments } = await getStore();
  const inCourses = { courseId: { $in: [...courseIds] } };
  const [byCourse, students] = await Promise.all([
    enrollments.aggregate<{ _id: string; n: number }>([{ $match: inCourses }, { $group: { _id: "$courseId", n: { $sum: 1 } } }]),
    enrollments.aggregate<{ n: number }>([{ $match: inCourses }, { $group: { _id: "$studentId" } }, { $count: "n" }]),
  ]);
  return { total: byCourse.reduce((sum, r) => sum + r.n, 0), students: students[0]?.n ?? 0, perCourse: byCourse.map((r) => [r._id, r.n]) };
}

/** One key per exact set of courses, so a teacher's figures can only ever be served to someone who runs the same courses. */
const totalsKey = (courseIds: readonly string[]) => ENROLLMENT_TOTALS_CACHE + createHash("sha1").update([...courseIds].sort().join(",")).digest("hex");

/**
 * The numbers behind a teacher's start page, without reading the enrolments one by one.
 *
 * What costs more the longer the school runs — the totals — is counted inside the database (so a few rows travel, not
 * every document) and reused for {@link ENROLLMENT_TOTALS_TTL_SECONDS} seconds, so most page views do not count at all.
 * What a teacher watches for — who joined just now, the last two weeks — is read live and is bounded by recent
 * activity, not by history (both use the `courseId + enrolledAt` index).
 */
export async function enrollmentStats(courseIds: readonly string[], now = Date.now(), newestLimit = 5): Promise<EnrollmentStats> {
  if (!courseIds.length) return { total: 0, students: 0, perCourse: new Map(), recentAt: [], newest: [] };
  const { enrollments } = await getStore();
  const inCourses = { courseId: { $in: [...courseIds] } };
  const since = new Date(now - RECENT_DAYS * 86400_000).toISOString();

  const [totals, recent, newest] = await Promise.all([
    cached(totalsKey(courseIds), ENROLLMENT_TOTALS_TTL_SECONDS, () => countTotals(courseIds)),
    enrollments.find({ ...inCourses, enrolledAt: { $gte: since } }, { fields: ["enrolledAt"] }),
    enrollments.find(inCourses, { sort: { enrolledAt: -1 }, limit: newestLimit, fields: ["id", "courseId", "studentId", "enrolledAt"] }),
  ]);

  return {
    total: totals.total,
    students: totals.students,
    perCourse: new Map(totals.perCourse),
    recentAt: recent.map((e) => e.enrolledAt),
    newest: newest as NewestEnrollment[],
  };
}
