"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { closeResaleGroup, createResaleGroup } from "@/server/dal/resale.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { addTeamMember, removeTeamMember, setDirectoryVisibility } from "@/server/dal/team.dal";
import { ForbiddenError, NotFoundError, TeamError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

const emailSchema = z.object({ email: z.string().trim().toLowerCase().min(1, "required").email("invalidEmail").max(254, "invalidEmail") });

const groupSchema = z.object({
  sourceId: z.string().trim().min(1, "required").max(64, "invalid"),
  groupName: z.string().trim().min(2, "nameShort").max(60, "invalid"),
  // Somoni, whole numbers: nobody sells a lesson for 12.5. The field is absent while payments are off (price 0).
  price: z.string().trim().regex(/^\d{0,7}$/, "numberInvalid").default("").transform(Number),
});

/** Codes reach the screen as dictionary keys: `senior.errors` for the team's own, `auth.errors` for the common ones. */
function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof TeamError) return { ok: false, error: error.code, values };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
  console.error("[team] action failed", error);
  return { ok: false, error: "generic", values };
}

function refresh(locale: string, ...paths: string[]) {
  const l = isLocale(locale) ? locale : "en";
  for (const p of paths) revalidatePath(withLocale(l, p));
}

export async function addMemberAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = emailSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await addTeamMember(parsed.data.email);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, "/senior", "/senior/team");
  return { ok: true, message: "added" };
}

export async function removeMemberAction(locale: string, memberId: string): Promise<ActionResult> {
  if (typeof memberId !== "string" || !memberId) return { ok: false, error: "invalid" };
  try {
    await removeTeamMember(memberId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, "/senior", "/senior/team");
  return { ok: true };
}

export async function setDirectoryAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  try {
    await setDirectoryVisibility(formData.get("listed") === "on");
  } catch (error) {
    return failure(error);
  }
  refresh(locale, "/senior/settings", "/instructors", "/");
  return { ok: true, message: "saved" };
}

export async function createGroupAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = groupSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  if (!values.price?.trim() && (await arePaymentsEnabled())) return { ok: false, error: "invalid", fieldErrors: { price: ["required"] }, values };
  try {
    await createResaleGroup(parsed.data);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale, "/senior/resale", "/teacher/courses");
  return { ok: true, message: "created" };
}

export async function closeGroupAction(locale: string, courseId: string): Promise<ActionResult> {
  if (typeof courseId !== "string" || !courseId) return { ok: false, error: "invalid" };
  try {
    await closeResaleGroup(courseId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, "/senior/resale", "/teacher/courses");
  return { ok: true };
}
