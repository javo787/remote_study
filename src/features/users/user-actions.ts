"use server";

import { revalidatePath } from "next/cache";
import { fieldErrors, formValues } from "@/lib/form";
import { assertPermission } from "@/server/auth";
import { setUserRole, setUserStatus } from "@/server/dal/users.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { roleChangeSchema, statusChangeSchema } from "./user-schema";

type State = ActionResult | null;

/** Error codes returned to the UI: "self" → admin.users.cannotSelf, the rest live under auth.errors. */
function failure(error: unknown): ActionResult {
  if (error instanceof ForbiddenError) return { ok: false, error: error.message === "self" ? "self" : "forbidden" };
  if (error instanceof UnauthorizedError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  return { ok: false, error: "generic" };
}

export async function changeRoleAction(_prev: State, formData: FormData): Promise<State> {
  const parsed = roleChangeSchema.safeParse(formValues(formData));
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    const admin = await assertPermission("user:manage");
    // Enforced here and again in the DAL — never rely on the UI hiding the control.
    if (admin.id === parsed.data.userId) return { ok: false, error: "self" };
    await setUserRole(parsed.data.userId, parsed.data.role);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/[locale]", "layout");
  return { ok: true, message: "roleUpdated" };
}

export async function setStatusAction(userId: string, status: "active" | "suspended"): Promise<ActionResult> {
  const parsed = statusChangeSchema.safeParse({ userId, status });
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    const admin = await assertPermission("user:manage");
    if (admin.id === parsed.data.userId) return { ok: false, error: "self" };
    await setUserStatus(parsed.data.userId, parsed.data.status);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/[locale]", "layout");
  return { ok: true, message: "statusUpdated" };
}
