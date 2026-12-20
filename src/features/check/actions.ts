"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LIMITS } from "@/lib/exam/limits";
import { isLocale, withLocale } from "@/lib/i18n";
import { saveSessionCheck, setSessionCheckStatus } from "@/server/dal/checks.dal";
import { ExamError } from "@/server/dal/tests.dal";
import { CheckError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export type CheckResult = { ok: true } | { ok: false; error: string };

const idSchema = z.string().min(1).max(64);
const statusSchema = z.enum(["published", "closed"]);

function failure(error: unknown): CheckResult {
  if (error instanceof ExamError || error instanceof CheckError) return { ok: false, error: error.code };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  console.error("[check] action failed", error);
  return { ok: false, error: "generic" };
}

/** Every screen that shows a lesson's check: its page for each role, the lists, the calendar and the students' tests. */
function refresh(locale: string, sessionId: string) {
  const l = isLocale(locale) ? locale : "en";
  for (const path of [`/mentor/attendance/${sessionId}`, `/teacher/schedule/${sessionId}`, "/teacher/schedule", "/teacher/tests", "/mentor", "/dashboard/tests", "/dashboard/calendar"]) revalidatePath(withLocale(l, path));
}

/** The teacher writes or rewrites the check of one lesson. */
export async function saveCheckAction(locale: string, sessionId: string, source: string): Promise<CheckResult> {
  if (!idSchema.safeParse(sessionId).success || typeof source !== "string" || source.length > LIMITS.source) return { ok: false, error: "generic" };
  try {
    await saveSessionCheck(sessionId, source);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, sessionId);
  return { ok: true };
}

/** The mentor (or the teacher) opens the check for the room, or closes it. */
export async function setCheckStatusAction(locale: string, sessionId: string, status: string): Promise<CheckResult> {
  const parsed = statusSchema.safeParse(status);
  if (!idSchema.safeParse(sessionId).success || !parsed.success) return { ok: false, error: "generic" };
  try {
    await setSessionCheckStatus(sessionId, parsed.data);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, sessionId);
  return { ok: true };
}
