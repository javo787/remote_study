"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { gradeSubmission, returnSubmission, submitWork } from "@/server/dal/homework.dal";
import { ForbiddenError, HomeworkError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

const submitSchema = z.object({
  answer: z.string().max(5000, "aboutLong").optional(),
  link: z.string().max(500, "invalidLink").optional(),
});

const reviewSchema = z.object({
  intent: z.enum(["grade", "return"]),
  score: z.string().optional(),
  feedback: z.string().max(1000, "aboutLong").optional(),
});

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
  if (error instanceof HomeworkError) return { ok: false, error: error.code, values };
  return { ok: false, error: "generic", values };
}

function refresh(locale: string, assignmentId: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of [`/dashboard/assignments/${assignmentId}`, "/dashboard/assignments", "/dashboard/calendar", "/dashboard", `/teacher/assignments/${assignmentId}`, "/teacher/assignments", "/teacher"]) revalidatePath(withLocale(l, p));
}

export async function submitWorkAction(assignmentId: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = submitSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await submitWork(assignmentId, { ...parsed.data, images: formData.getAll("images").filter((v): v is string => typeof v === "string") });
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, assignmentId);
  return { ok: true, message: "handedIn" };
}

/** One form, two buttons: "grade" (a score and an optional comment) or "return" (a comment that says what to redo). */
export async function reviewWorkAction(assignmentId: string, studentId: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = reviewSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  const { intent, score, feedback } = parsed.data;
  try {
    if (intent === "return") await returnSubmission(assignmentId, studentId, feedback ?? "");
    else {
      const n = score === undefined || score.trim() === "" ? Number.NaN : Number(score);
      await gradeSubmission(assignmentId, studentId, n, feedback);
    }
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, assignmentId);
  return { ok: true, message: intent === "return" ? "returned" : "graded" };
}
