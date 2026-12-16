"use server";

import { revalidatePath } from "next/cache";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { applyToTeach, decideApplication } from "@/server/dal/teacher-applications.dal";
import { ApplicationError, ForbiddenError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { applySchema, decisionSchema } from "./schema";

type State = ActionResult | null;

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof ApplicationError) return { ok: false, error: error.code, values };
  return { ok: false, error: "generic", values };
}

const refresh = (locale: string, paths: string[]) => {
  const l = isLocale(locale) ? locale : "en";
  for (const p of paths) revalidatePath(withLocale(l, p));
};

export async function applyToTeachAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = applySchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await applyToTeach(parsed.data);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, ["/dashboard/teach", "/admin/applications"]);
  return { ok: true, message: "sent" };
}

export async function decideApplicationAction(userId: string, locale: string, decision: string, note?: string): Promise<ActionResult> {
  const parsed = decisionSchema.safeParse({ decision, note });
  if (!parsed.success || typeof userId !== "string" || !userId) return { ok: false, error: "invalid" };
  try {
    await decideApplication(userId, parsed.data.decision, parsed.data.note);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, ["/admin/applications", "/admin/users"]);
  return { ok: true };
}
