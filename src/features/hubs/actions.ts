"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { assignCourseToHub, assignMentorToHub, createHub, setHubArchived, updateHub } from "@/server/dal/hubs.dal";
import { ForbiddenError, HubError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

// Messages are keys under `hubs.errors`.
const hubSchema = z.object({ name: z.string().trim().min(2, "nameShort").max(80, "nameLong"), city: z.string().trim().max(80).default("") });

function failure(error: unknown, values?: Record<string, string>): ActionResult {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
  if (error instanceof HubError) return { ok: false, error: error.code, values };
  return { ok: false, error: "generic", values };
}

const refresh = (locale: string) => {
  const l = isLocale(locale) ? locale : "en";
  for (const p of ["/admin/hubs", "/mentor/class", "/admin/users"]) revalidatePath(withLocale(l, p));
};

export async function createHubAction(locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = hubSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await createHub(parsed.data);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "created" };
}

export async function updateHubAction(id: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = hubSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await updateHub(id, parsed.data);
  } catch (error) {
    return failure(error, values);
  }
  refresh(locale);
  return { ok: true, message: "saved" };
}

const id = z.string().min(1).max(100);

export async function archiveHubAction(hubId: string, archived: boolean, locale: string): Promise<ActionResult> {
  if (!id.safeParse(hubId).success) return { ok: false, error: "invalid" };
  try {
    await setHubArchived(hubId, archived === true);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}

export async function assignMentorAction(userId: string, hubId: string | null, locale: string): Promise<ActionResult> {
  if (!id.safeParse(userId).success || (hubId !== null && !id.safeParse(hubId).success)) return { ok: false, error: "invalid" };
  try {
    await assignMentorToHub(userId, hubId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}

export async function assignCourseAction(courseId: string, hubId: string | null, locale: string): Promise<ActionResult> {
  if (!id.safeParse(courseId).success || (hubId !== null && !id.safeParse(hubId).success)) return { ok: false, error: "invalid" };
  try {
    await assignCourseToHub(courseId, hubId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale);
  return { ok: true };
}
