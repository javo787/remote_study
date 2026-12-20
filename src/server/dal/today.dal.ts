import "server-only";
import { lessonReadyAt, waitMinutes } from "@/lib/pace";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { ForbiddenError } from "@/server/errors";
import { getStreak } from "./calendar.dal";
import { myCourseDocs, myEnrollments, myLessonLog } from "./_mine";
import { listMyAssignments } from "./homework.dal";
import { listMyTests } from "./tests.dal";

/**
 * "Today": the one screen that answers "what do I have to do now?". The old home page only looked back (charts of what
 * was done); a student who has to be pushed needs the next thing, in order, with nothing to decide: the class that is
 * starting, work that was sent back or is late, work that is due soon, the lesson to watch, the test to take.
 */
export const DUE_SOON_HOURS = 72;
export const TODAY_WORK_LIMIT = 5;
const CLASS_LOOKAHEAD_HOURS = 36;

export interface TodayDto {
  streak: { days: number; last7: boolean[] };
  nextClass?: { id: string; title: string; courseId: string; courseTitle: string; startsAt: string; durationMin: number; live: boolean };
  /** Redo first, then late, then due soon. */
  work: Array<{ id: string; title: string; courseTitle: string; dueAt: string; kind: "redo" | "missing" | "due" }>;
  lessons: Array<{ courseId: string; courseTitle: string; title: string; durationMin: number; waitMin: number }>;
  tests: Array<{ id: string; title: string; courseTitle: string; inProgress: boolean; /** Below the pass mark, and the test lets the student try again. */ retake: boolean }>;
  /** Nothing is waiting for the student. */
  clear: boolean;
}

export async function getStudentToday(now = Date.now()): Promise<TodayDto> {
  const user = await assertPermission("calendar:view");
  if (user.role !== "student") throw new ForbiddenError();
  const { sessions } = await getStore();

  const mine = await myEnrollments(user.id);
  const courseIds = mine.map((e) => e.courseId);
  const [docs, nearby, log, assignments, exams, streak] = await Promise.all([
    myCourseDocs(user.id),
    courseIds.length
      ? sessions.find({ courseId: { $in: courseIds }, status: { $in: ["scheduled", "live"] }, startsAt: { $lte: new Date(now + CLASS_LOOKAHEAD_HOURS * 3_600_000).toISOString() } }, { fields: ["id", "title", "courseId", "startsAt", "durationMin"] })
      : [],
    myLessonLog(user.id),
    listMyAssignments(now),
    listMyTests(),
    getStreak(),
  ]);
  const titleOf = new Map(docs.map((c) => [c.id, c.title]));

  const upcoming = nearby.filter((s) => Date.parse(s.startsAt) + s.durationMin * 60_000 > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const nextClass = upcoming ? { ...upcoming, courseTitle: titleOf.get(upcoming.courseId) ?? "", live: Date.parse(upcoming.startsAt) <= now } : undefined;

  type Kind = TodayDto["work"][number]["kind"];
  const rank: Record<Kind, number> = { redo: 0, missing: 1, due: 2 };
  const kindOf = (a: (typeof assignments)[number]): Kind | null => {
    if (a.closed) return null;
    if (a.status === "returned") return "redo";
    if (a.status === "missing") return "missing";
    if (a.status === "assigned" && Date.parse(a.dueAt) - now <= DUE_SOON_HOURS * 3_600_000) return "due";
    return null;
  };
  const work: TodayDto["work"] = assignments
    .flatMap((a) => {
      const kind = kindOf(a);
      return kind ? [{ id: a.id, title: a.title, courseTitle: a.courseTitle, dueAt: a.dueAt, kind }] : [];
    })
    .sort((a, b) => rank[a.kind] - rank[b.kind] || a.dueAt.localeCompare(b.dueAt))
    .slice(0, TODAY_WORK_LIMIT);

  const lastAt = new Map<string, string>();
  for (const l of log) if (l.at > (lastAt.get(l.courseId) ?? "")) lastAt.set(l.courseId, l.at);
  const lessons = mine
    .flatMap((e) => {
      const course = docs.find((c) => c.id === e.courseId);
      const next = course?.modules.flatMap((m) => m.lessons)[e.lessonsDone];
      if (!course || !next || e.completedAt) return [];
      const last = lastAt.get(e.courseId);
      const since = last && last > e.enrolledAt ? last : e.enrolledAt;
      return [{ courseId: course.id, courseTitle: course.title, title: next.title, durationMin: next.durationMin, waitMin: waitMinutes(lessonReadyAt(since, next.durationMin), now), since }];
    })
    .sort((a, b) => b.since.localeCompare(a.since)) // the course studied most recently first
    .slice(0, 3)
    .map(({ since: _since, ...l }) => l);

  const tests = exams
    .filter((t) => t.state === "open" || t.state === "inProgress" || t.canRetake)
    .sort((a, b) => Number(b.state === "inProgress") - Number(a.state === "inProgress"))
    .slice(0, 3)
    .map((t) => ({ id: t.id, title: t.title, courseTitle: t.courseTitle, inProgress: t.state === "inProgress", retake: t.canRetake }));

  return { streak, ...(nextClass ? { nextClass } : {}), work, lessons, tests, clear: !nextClass && !work.length && !lessons.length && !tests.length };
}
