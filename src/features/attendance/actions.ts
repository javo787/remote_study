"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ATTENDANCE_STATUSES } from "@/lib/attendance";
import { formatTime } from "@/lib/date";
import { isLocale, withLocale } from "@/lib/i18n";
import { saveAttendance } from "@/server/dal/attendance.dal";
import { AttendanceError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

const marksSchema = z
  .array(z.object({ studentId: z.string().min(1).max(64), status: z.enum(ATTENDANCE_STATUSES), remark: z.string().max(200).optional() }))
  .max(200);

export type SaveAttendanceResult = { ok: true; saved: number; time: string } | { ok: false; error: string };

/**
 * Saves the changed marks of one lesson. The time comes back already formatted: the server and the browser
 * disagree on some locales (Tajik, Uzbek), so the screen never formats dates itself.
 */
export async function saveAttendanceAction(locale: string, sessionId: string, marks: unknown): Promise<SaveAttendanceResult> {
  const l = isLocale(locale) ? locale : "en";
  const parsed = marksSchema.safeParse(marks);
  if (typeof sessionId !== "string" || sessionId.length > 64 || !parsed.success) return { ok: false, error: "generic" };
  try {
    const { saved, markedAt } = await saveAttendance(sessionId, parsed.data);
    for (const path of [`/mentor/attendance/${sessionId}`, `/teacher/schedule/${sessionId}`, "/mentor", "/mentor/class", "/teacher/schedule", "/teacher/students"]) revalidatePath(withLocale(l, path));
    return { ok: true, saved, time: formatTime(markedAt, l) };
  } catch (error) {
    if (error instanceof AttendanceError) return { ok: false, error: error.code };
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
    console.error("[attendance] save failed", error);
    return { ok: false, error: "generic" };
  }
}
