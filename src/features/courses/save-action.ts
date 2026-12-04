"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isLocale } from "@/lib/i18n";
import { toggleSaved } from "@/server/dal/courses.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

const schema = z.object({
  courseId: z.string().min(1).max(80),
  locale: z.string().refine(isLocale),
});

/** Bookmark / un-bookmark a published course for the signed-in user. Error codes are `auth.errors` keys. */
export async function toggleSavedAction(courseId: string, locale: string): Promise<ActionResult<{ saved: boolean }>> {
  const parsed = schema.safeParse({ courseId, locale });
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const saved = await toggleSaved(parsed.data.courseId);
    revalidatePath(`/${parsed.data.locale}/dashboard/saved`);
    return { ok: true, data: { saved } };
  } catch (error) {
    if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return { ok: false, error: "forbidden" };
    throw error;
  }
}
