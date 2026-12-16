"use server";

import { revalidatePath } from "next/cache";
import { zonedToInstant } from "@/lib/date";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { cancelSession, closeAssignment, createAssignment, createSession, setSessionMeetingUrl } from "@/server/dal/calendar.dal";
import { BroadcastError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { assignmentSchema, linkSchema, sessionSchema } from "./schema";

type State = ActionResult | null;

const PAST_SLACK_MS = 15 * 60_000;

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
  if (error instanceof BroadcastError && error.code === "invalidLink") return { ok: false, error: "invalid", fieldErrors: { meetingUrl: ["meetingUrlInvalid"] }, values };
  return { ok: false, error: "generic", values };
}

function refresh(locale: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of ["/dashboard/calendar", "/teacher/schedule", "/teacher/assignments", "/teacher"]) revalidatePath(withLocale(l, p));
}

export async function createSessionAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = sessionSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  const [h, m] = parsed.data.time.split(":").map(Number) as [number, number];
  const startsAt = zonedToInstant(parsed.data.date, h, m);
  // The form stops past dates with `min`, but a form is only a request: the server says no too (a few minutes of slack for a lesson that is just starting).
  if (startsAt.getTime() < Date.now() - PAST_SLACK_MS) return { ok: false, error: "invalid", fieldErrors: { date: ["datePast"] }, values };
  try {
    await createSession({ courseId: parsed.data.courseId, title: parsed.data.title, startsAt: startsAt.toISOString(), durationMin: parsed.data.durationMin, meetingUrl: parsed.data.meetingUrl || undefined });
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "created" };
}

export async function setSessionLinkAction(id: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = linkSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await setSessionMeetingUrl(id, parsed.data.meetingUrl || null);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "saved" };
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
  const dueAt = zonedToInstant(parsed.data.date, 23, 59);
  if (dueAt.getTime() < Date.now()) return { ok: false, error: "invalid", fieldErrors: { date: ["datePast"] }, values };
  try {
    await createAssignment({ courseId: parsed.data.courseId, title: parsed.data.title, dueAt: dueAt.toISOString(), maxScore: parsed.data.maxScore });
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
