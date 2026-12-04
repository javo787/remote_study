"use server";

import { fieldErrors, formValues } from "@/lib/form";
import { newsletterSchema } from "@/features/auth/schema";
import type { ActionResult } from "@/types";

/**
 * Newsletter signup. NOTE: stub — validates and acknowledges, but nothing is stored or sent yet.
 * Plug your email provider in here.
 */
export async function subscribeAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult | null> {
  const values = formValues(formData);
  const parsed = newsletterSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  return { ok: true, message: "subscribed" };
}
