"use server";

import { revalidatePath } from "next/cache";
import { isLocale, withLocale } from "@/lib/i18n";
import { markPayoutPaid } from "@/server/dal/finance.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

export async function markPayoutPaidAction(id: string, locale: string): Promise<ActionResult> {
  if (typeof id !== "string" || !id) return { ok: false, error: "invalid" };
  try {
    await markPayoutPaid(id);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
    return { ok: false, error: "generic" };
  }
  revalidatePath(withLocale(isLocale(locale) ? locale : "en", "/admin/finance"));
  return { ok: true, message: "paid" };
}
