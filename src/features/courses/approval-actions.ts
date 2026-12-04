"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { decideCourse } from "@/server/dal/courses.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

const reasonSchema = z.object({ reason: z.string().trim().min(1, "required").max(500, "invalid") });

function failure(error: unknown): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  return { ok: false, error: "generic" };
}

function refresh(locale: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of ["/admin", "/admin/courses", "/admin/courses/approvals", "/teacher/courses"]) revalidatePath(withLocale(l, p));
}

export async function approveCourseAction(courseId: string, locale: string): Promise<ActionResult> {
  if (typeof courseId !== "string" || !courseId) return { ok: false, error: "invalid" };
  try {
    await decideCourse(courseId, "approve");
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true, message: "approved" };
}

export async function rejectCourseAction(courseId: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const parsed = reasonSchema.safeParse(formValues(formData));
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: formValues(formData) };
  try {
    await decideCourse(courseId, "reject", parsed.data.reason);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true, message: "rejected" };
}
