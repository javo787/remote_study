"use server";

import { revalidatePath } from "next/cache";
import { isLocale, withLocale } from "@/lib/i18n";
import { completeLesson } from "@/server/dal/courses.dal";
import { ForbiddenError, NotFoundError, ProgressError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

export async function completeLessonAction(courseId: string, lessonId: string, locale: string): Promise<ActionResult<{ completed: boolean }>> {
  if (typeof courseId !== "string" || typeof lessonId !== "string" || !courseId || !lessonId) return { ok: false, error: "invalid" };
  let completed: boolean;
  try {
    completed = (await completeLesson(courseId, lessonId)).completed;
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
    if (error instanceof ProgressError) return { ok: false, error: error.code };
    return { ok: false, error: "generic" };
  }
  const l = isLocale(locale) ? locale : "en";
  for (const p of [`/dashboard/courses/${courseId}`, "/dashboard", "/dashboard/courses/live", "/dashboard/courses/recorded", "/dashboard/calendar", "/dashboard/certificates", "/teacher", "/teacher/students", "/teacher/analytics"]) revalidatePath(withLocale(l, p));
  return { ok: true, data: { completed } };
}
