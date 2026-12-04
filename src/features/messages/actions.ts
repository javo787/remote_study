"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, formValues } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { markConversationRead, sendMessage } from "@/server/dal/messages.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";

type State = ActionResult | null;

const messageSchema = z.object({ text: z.string().trim().min(1, "required").max(2000) });

function refresh(locale: string) {
  const l = isLocale(locale) ? locale : "en";
  revalidatePath(withLocale(l, "/dashboard/messages"));
  revalidatePath(withLocale(l, "/teacher/messages"));
}

export async function sendMessageAction(conversationId: string, locale: string, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = messageSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  try {
    await sendMessage(conversationId, parsed.data.text);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values };
    if (error instanceof NotFoundError) return { ok: false, error: "notFound", values };
    return { ok: false, error: "generic", values };
  }
  refresh(locale);
  return { ok: true, message: String(Date.now()) };
}

export async function markReadAction(conversationId: string): Promise<void> {
  try {
    await markConversationRead(conversationId);
  } catch {
    /* read receipts are best-effort */
  }
}
