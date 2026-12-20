"use server";

import { AuthError } from "next-auth";
import { fieldErrors, formValues, safeNext } from "@/lib/form";
import { withWelcome } from "@/lib/welcome";
import { isLocale, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { cookies } from "next/headers";
import { z } from "zod";
import { signIn, signOut } from "@/server/auth";
import { resolveFirebaseSignIn } from "@/server/firebase-auth";
import { localAuthEnabled } from "@/server/firebase-config";
import { removePushToken } from "@/server/dal/notifications.dal";
import { findUserByEmail, registerUser } from "@/server/dal/users.dal";
import { PUSH_COOKIE } from "@/server/push-cookie";
import { clientIp, rateLimit } from "@/server/rate-limit";
import type { ActionResult, Locale } from "@/types";
import { forgotSchema, loginSchema, registerSchema } from "./schema";

type State = ActionResult | null;

export async function loginAction(locale: Locale, next: string | undefined, _prev: State, formData: FormData): Promise<State> {
  if (!localAuthEnabled()) return { ok: false, error: "generic" };
  const values = formValues(formData);
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: { email: values.email ?? "" } };

  // Password guessing: a few tries per address from one place, and a looser cap per place (a hub room shares one IP).
  const ip = await clientIp();
  const [perEmail, perIp] = await Promise.all([
    rateLimit(`login:${ip}:${parsed.data.email}`, 10, 15 * 60),
    rateLimit(`login-ip:${ip}`, 100, 15 * 60),
  ]);
  if (!perEmail.ok || !perIp.ok) return { ok: false, error: "tooMany", values: { email: parsed.data.email } };

  const known = await findUserByEmail(parsed.data.email);
  if (known?.status === "suspended") return { ok: false, error: "suspended", values: { email: parsed.data.email } };

  const redirectTo = safeNext(next, locale) ?? withLocale(locale, homeForRole(known?.role ?? "student"));
  try {
    await signIn("credentials", { email: parsed.data.email, password: parsed.data.password, redirectTo });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "invalidCredentials", values: { email: parsed.data.email } };
    throw error; // the redirect itself is thrown by signIn and must propagate
  }
  return null;
}

export async function registerAction(locale: Locale, _prev: State, formData: FormData): Promise<State> {
  if (!localAuthEnabled()) return { ok: false, error: "generic" };
  const values = formValues(formData);
  const { password: _p, confirm: _c, ...echo } = values;
  const parsed = registerSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: echo };

  const { firstName, lastName, email, password } = parsed.data;
  if (!(await rateLimit(`register-ip:${await clientIp()}`, 30, 60 * 60)).ok) return { ok: false, error: "tooMany", values: echo };
  const created = await registerUser({ name: `${firstName} ${lastName}`, email, password });
  if (!created) return { ok: false, error: "exists", fieldErrors: { email: ["exists"] }, values: echo };

  try {
    await signIn("credentials", { email, password, redirectTo: withWelcome(withLocale(locale, homeForRole("student"))) });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "generic", values: echo };
    throw error;
  }
  return null;
}

/**
 * Always answers the same way whether or not the address exists (no account enumeration).
 * NOTE: no mail transport is wired up yet — plug your provider in here.
 */
export async function forgotPasswordAction(_prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = forgotSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values };
  return { ok: true, message: "sent" };
}

const firebaseSignInSchema = z.object({
  idToken: z.string().min(20).max(8000),
  name: z.string().max(200).optional(),
});

/**
 * Second half of a Firebase sign-in: the browser has already authenticated with Firebase (email + password
 * or Google) and hands over the ID token. We verify it, find or create the user, and start our own session.
 * Called with arguments rather than a form, so it reports problems as `error` codes the UI translates.
 */
export async function firebaseSignInAction(input: {
  locale: Locale;
  next?: string;
  idToken: string;
  name?: string;
}): Promise<ActionResult> {
  if (localAuthEnabled() || !isLocale(input.locale)) return { ok: false, error: "generic" };
  const parsed = firebaseSignInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "generic" };

  if (!(await rateLimit(`firebase-signin-ip:${await clientIp()}`, 100, 15 * 60)).ok) return { ok: false, error: "tooMany" };

  const resolved = await resolveFirebaseSignIn(parsed.data);
  if (!resolved.ok) return { ok: false, error: resolved.reason === "invalidToken" || resolved.reason === "noEmail" ? "generic" : resolved.reason };

  const landing = safeNext(input.next, input.locale) ?? withLocale(input.locale, homeForRole(resolved.user.role));
  // A brand-new account gets the one-time "install the app" offer on its first page.
  const redirectTo = resolved.created ? withWelcome(landing) : landing;
  try {
    await signIn("firebase", { ...parsed.data, redirectTo });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "generic" };
    throw error; // the redirect itself
  }
  return { ok: true };
}

export async function logoutAction(locale: Locale): Promise<void> {
  // Stop pushing this account's notifications to this browser (it may be a shared computer).
  try {
    const jar = await cookies();
    const token = jar.get(PUSH_COOKIE)?.value;
    if (token) await removePushToken(token);
    jar.delete(PUSH_COOKIE);
  } catch {
    // best effort — signing out must always work
  }
  await signOut({ redirectTo: withLocale(locale, "/") });
}
