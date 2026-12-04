"use server";

import { revalidatePath } from "next/cache";
import { zonedToInstant } from "@/lib/date";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { cancelSession, closeAssignment, createAssignment, createSession, markSubmitted } from "@/server/dal/calendar.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { assignmentSchema, sessionSchema } from "./schema";

type State = ActionResult | null;

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
  return { ok: false, error: "generic", values };
}

function refresh(locale: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of ["/dashboard/calendar", "/teacher/schedule", "/teacher/assignments", "/teacher"]) revalidatePath(withLocale(l, p));
}

export async function markSubmittedAction(assignmentId: string, locale: string): Promise<ActionResult> {
  if (typeof assignmentId !== "string" || !assignmentId) return { ok: false, error: "invalid" };
  try {
    await markSubmitted(assignmentId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}

export async function createSessionAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = sessionSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  const [h, m] = parsed.data.time.split(":").map(Number) as [number, number];
  try {
    await createSession({ courseId: parsed.data.courseId, title: parsed.data.title, startsAt: zonedToInstant(parsed.data.date, h, m).toISOString(), durationMin: parsed.data.durationMin });
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "created" };
}

export async function cancelSessionAction(id: string, locale: string): Promise<ActionResult> {
  try {
    await cancelSession(id);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}

export async function createAssignmentAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = assignmentSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await createAssignment({ courseId: parsed.data.courseId, title: parsed.data.title, dueAt: zonedToInstant(parsed.data.date, 23, 59).toISOString(), maxScore: parsed.data.maxScore });
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "created" };
}

export async function closeAssignmentAction(id: string, locale: string): Promise<ActionResult> {
  try {
    await closeAssignment(id);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}
