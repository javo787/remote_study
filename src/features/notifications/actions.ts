"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { isLocale } from "@/lib/i18n";
import { markNotificationsRead, registerPushToken, removePushToken } from "@/server/dal/notifications.dal";
import { PUSH_COOKIE } from "@/server/push-cookie";
import type { ActionResult } from "@/types";

const tokenSchema = z.string().min(20).max(4096);

export async function markNotificationsReadAction(ids?: string[]): Promise<void> {
  await markNotificationsRead(ids?.slice(0, 100));
}

export async function savePushTokenAction(token: string, locale: string): Promise<ActionResult> {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success || !isLocale(locale)) return { ok: false, error: "invalid" };
  await registerPushToken(parsed.data, locale);
  (await cookies()).set(PUSH_COOKIE, parsed.data, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 24 * 3600 });
  return { ok: true };
}

export async function removePushTokenAction(token: string): Promise<ActionResult> {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return { ok: false, error: "invalid" };
  await removePushToken(parsed.data);
  (await cookies()).delete(PUSH_COOKIE);
  return { ok: true };
}
