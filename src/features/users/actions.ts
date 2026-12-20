"use server";

import { revalidatePath } from "next/cache";
import { fieldErrors, formValues } from "@/lib/form";
import { changePassword, updateProfile } from "@/server/dal/users.dal";
import { getPlatformSettings, updatePlatformSettings } from "@/server/dal/settings.dal";
import { ForbiddenError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { passwordSchema, platformSettingsSchema, profileSchema } from "./schema";

type State = ActionResult | null;

export async function updateProfileAction(_prev: State, formData: FormData): Promise<State> {
  const values = { ...formValues(formData), languages: formData.getAll("languages").join(",") };
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  const { firstName, lastName, ...rest } = parsed.data;
  try {
    await updateProfile({ name: `${firstName} ${lastName}`, ...rest });
  } catch (error) {
    if (error instanceof ForbiddenError && error.message === "email-taken") return { ok: false, error: "invalid", fieldErrors: { email: ["emailTaken"] }, values };
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
    return { ok: false, error: "generic", values };
  }
  revalidatePath("/", "layout"); // the top bar shows the name
  return { ok: true, message: "saved" };
}

export async function changePasswordAction(_prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = passwordSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    const ok = await changePassword(parsed.data.current, parsed.data.next);
    if (!ok) return { ok: false, error: "invalid", fieldErrors: { current: ["wrongPassword"] } };
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    return { ok: false, error: "generic" };
  }
  return { ok: true, message: "updated" };
}

export async function updatePlatformSettingsAction(_prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = platformSettingsSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await getPlatformSettings(); // asserts permission
    await updatePlatformSettings(parsed.data);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
    return { ok: false, error: "generic", values };
  }
  revalidatePath("/", "layout"); // prices and the finance menu appear or disappear everywhere
  return { ok: true, message: "saved" };
}
