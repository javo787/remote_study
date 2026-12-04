"use server";

import { AuthError } from "next-auth";
import { fieldErrors, formValues, safeNext } from "@/lib/form";
import { withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { signIn, signOut } from "@/server/auth";
import { findUserByEmail, registerUser } from "@/server/dal/users.dal";
import type { ActionResult, Locale } from "@/types";
import { forgotSchema, loginSchema, registerSchema } from "./schema";

type State = ActionResult | null;

export async function loginAction(locale: Locale, next: string | undefined, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: { email: values.email ?? "" } };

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
  const values = formValues(formData);
  const { password: _p, confirm: _c, ...echo } = values;
  const parsed = registerSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: echo };

  const { firstName, lastName, email, password, role } = parsed.data;
  const created = await registerUser({ name: `${firstName} ${lastName}`, email, password, role });
  if (!created) return { ok: false, error: "exists", fieldErrors: { email: ["exists"] }, values: echo };

  try {
    await signIn("credentials", { email, password, redirectTo: withLocale(locale, homeForRole(role)) });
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

export async function logoutAction(locale: Locale): Promise<void> {
  await signOut({ redirectTo: withLocale(locale, "/") });
}
