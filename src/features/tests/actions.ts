"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { deleteTest, enrollInCourse, ExamError, gradeAnswer, joinCourse, renewJoinCode, resetAttempt, saveTest, setTestStatus, startAttempt } from "@/server/dal/tests.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { testSchema } from "./schema";

function failure(error: unknown): ActionResult<never> {
  if (error instanceof ExamError) return { ok: false, error: error.code };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  console.error("[tests] action failed", error);
  return { ok: false, error: "generic" };
}

function refresh(locale: string, ...paths: string[]) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of ["/teacher/tests", "/dashboard/tests", ...paths]) revalidatePath(withLocale(l, p));
}

async function run<T>(locale: string, work: () => Promise<T>, ...paths: string[]): Promise<ActionResult<T>> {
  let data: T;
  try {
    data = await work();
  } catch (error) {
    return failure(error);
  }
  refresh(locale, ...paths);
  return { ok: true, data };
}

export async function saveTestAction(locale: string, testId: string | null, input: unknown): Promise<ActionResult<string>> {
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  return run(locale, () => saveTest(testId, parsed.data));
}

export async function setTestStatusAction(locale: string, testId: string, status: "published" | "closed") {
  if (status !== "published" && status !== "closed") return { ok: false as const, error: "invalid" };
  return run(locale, () => setTestStatus(testId, status));
}

export async function deleteTestAction(locale: string, testId: string): Promise<ActionResult> {
  const res = await run(locale, () => deleteTest(testId));
  // The page being looked at is gone: leave from the server so it never renders as "not found".
  if (res.ok) redirect(withLocale(isLocale(locale) ? locale : "en", "/teacher/tests"));
  return res;
}

export async function resetAttemptAction(locale: string, testId: string, attemptId: string): Promise<ActionResult> {
  const res = await run(locale, () => resetAttempt(testId, attemptId));
  if (res.ok) redirect(withLocale(isLocale(locale) ? locale : "en", `/teacher/tests/${testId}`));
  return res;
}

export async function gradeAnswerAction(locale: string, testId: string, attemptId: string, questionId: string, points: number, comment: string) {
  if ((points !== 0 && points !== 0.5 && points !== 1) || typeof comment !== "string") return { ok: false as const, error: "invalid" };
  return run(locale, () => gradeAnswer(testId, attemptId, questionId, points, comment));
}

export async function startAttemptAction(locale: string, testId: string) {
  return run(locale, () => startAttempt(testId));
}

/** `courseId`: set when the code is typed on a course's own page. */
export async function joinCourseAction(locale: string, code: string, courseId?: string) {
  if (typeof code !== "string" || code.length > 32 || (courseId !== undefined && typeof courseId !== "string")) return { ok: false as const, error: "badCode" };
  return run(locale, () => joinCourse(code, courseId), "/dashboard", "/dashboard/courses/live", "/dashboard/courses/recorded");
}

export async function enrollCourseAction(locale: string, courseId: string) {
  if (typeof courseId !== "string" || courseId.length > 64) return { ok: false as const, error: "notFound" };
  return run(locale, () => enrollInCourse(courseId), "/dashboard", "/dashboard/courses/live", "/dashboard/courses/recorded");
}

export async function renewJoinCodeAction(locale: string, courseId: string) {
  return run(locale, () => renewJoinCode(courseId), `/teacher/courses/${courseId}/students`);
}
