"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { assignMentor, removeMentor } from "@/server/dal/broadcast.dal";
import { BroadcastError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

const emailSchema = z.object({ email: z.string().trim().toLowerCase().min(1, "required").email("invalidEmail").max(254, "invalidEmail") });

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof BroadcastError && error.code === "mentorNotFound") return { ok: false, error: "invalid", fieldErrors: { email: ["mentorNotFound"] }, values };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
  console.error("[mentor] action failed", error);
  return { ok: false, error: "generic", values };
}

function refresh(locale: string, courseId: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of [`/teacher/courses/${courseId}/students`, "/mentor"]) revalidatePath(withLocale(l, p));
}

export async function assignMentorAction(locale: string, courseId: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = emailSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await assignMentor(courseId, parsed.data.email);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, courseId);
  return { ok: true, message: "added" };
}

export async function removeMentorAction(locale: string, courseId: string, mentorId: string): Promise<ActionResult> {
  if (typeof mentorId !== "string" || !mentorId) return { ok: false, error: "invalid" };
  try {
    await removeMentor(courseId, mentorId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, courseId);
  return { ok: true };
}
