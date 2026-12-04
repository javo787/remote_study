"use server";

import { revalidatePath } from "next/cache";
import { isLocale, withLocale } from "@/lib/i18n";
import { setCertificateStatus } from "@/server/dal/certificates.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

export async function setCertificateStatusAction(id: string, status: "issued" | "revoked", locale: string): Promise<ActionResult> {
  if (typeof id !== "string" || (status !== "issued" && status !== "revoked")) return { ok: false, error: "invalid" };
  try {
    await setCertificateStatus(id, status);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
    return { ok: false, error: "generic" };
  }
  revalidatePath(withLocale(isLocale(locale) ? locale : "en", "/admin/certificates"));
  return { ok: true };
}
