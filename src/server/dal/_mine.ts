import "server-only";
import { cache } from "react";
import { getStore } from "@/server/db";

/**
 * What nearly every student page reads: the student's enrolments, their learning log and the courses they are in.
 * Each is read once per request and shared (React's request cache), so the home page, which builds "Today", the
 * overview and the progress cards side by side, asks the database for them once instead of three or four times.
 *
 * Read-only on purpose: never use these inside something that writes and then reads again in the same request
 * (finishing a lesson, handing work in), because the answer would be the one from before the write.
 */
export const myEnrollments = cache(async (studentId: string) => (await getStore()).enrollments.find({ studentId }));

/** Newest first. Lessons stay in the log for a few months (see completeLesson), so this is a few hundred rows at most. */
export const myLessonLog = cache(async (studentId: string) => (await getStore()).lessonLog.find({ studentId }, { sort: { at: -1 } }));

/** Full documents: the "next lesson" of each course needs its lesson list. */
export const myCourseDocs = cache(async (studentId: string) => {
  const mine = await myEnrollments(studentId);
  return mine.length ? (await getStore()).courses.find({ id: { $in: mine.map((e) => e.courseId) } }) : [];
});
