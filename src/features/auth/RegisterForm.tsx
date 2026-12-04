"use client";

import { Mail, User } from "lucide-react";
import Link from "@/components/ui/Link";
import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { cn } from "@/lib/cn";
import { withLocale } from "@/lib/i18n";
import { registerAction } from "./actions";
import { PasswordInput } from "./PasswordInput";

export function RegisterForm({ defaultRole = "student" }: { defaultRole?: "student" | "teacher" }) {
  const { t, locale } = useI18n();
  const [state, action] = useActionState(registerAction.bind(null, locale), null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? {};
  const role = v.role ?? defaultRole;
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? (code === "exists" ? t.auth.register.exists : code)) : undefined;
  };

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.register.title}</h1>
      <p className="mt-2 text-muted">{t.auth.register.subtitle}</p>

      <form action={action} className="mt-8 space-y-5" noValidate>
        {failed && failed.error !== "invalid" && failed.error !== "exists" && <Alert tone="bad">{t.auth.errors.generic}</Alert>}

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">{t.auth.register.iWant}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(["student", "teacher"] as const).map((r) => (
              <label
                key={r}
                className={cn(
                  "flex cursor-pointer items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold ring-1 ring-inset ring-line transition",
                  "has-[:checked]:bg-brand-soft has-[:checked]:text-brand-ink has-[:checked]:ring-2 has-[:checked]:ring-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand",
                )}
              >
                <input type="radio" name="role" value={r} defaultChecked={role === r} className="sr-only" />
                {r === "student" ? t.auth.register.learn : t.auth.register.teach}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t.auth.register.firstName} htmlFor="firstName" error={fe("firstName")} required>
            <Input id="firstName" name="firstName" autoComplete="given-name" icon={<User />} placeholder={t.auth.register.firstNamePlaceholder} defaultValue={v.firstName} invalid={!!fe("firstName")} />
          </Field>
          <Field label={t.auth.register.lastName} htmlFor="lastName" error={fe("lastName")} required>
            <Input id="lastName" name="lastName" autoComplete="family-name" icon={<User />} placeholder={t.auth.register.lastNamePlaceholder} defaultValue={v.lastName} invalid={!!fe("lastName")} />
          </Field>
        </div>
        <Field label={t.auth.login.email} htmlFor="email" error={fe("email")} required>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" icon={<Mail />} placeholder={t.auth.login.emailPlaceholder} defaultValue={v.email} invalid={!!fe("email")} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t.auth.login.password} htmlFor="password" error={fe("password")} hint={t.auth.register.passwordHint} required>
            <PasswordInput id="password" name="password" autoComplete="new-password" placeholder={t.auth.login.passwordPlaceholder} showLabel={t.auth.login.showPassword} hideLabel={t.auth.login.hidePassword} invalid={!!fe("password")} />
          </Field>
          <Field label={t.auth.register.confirm} htmlFor="confirm" error={fe("confirm")} required>
            <PasswordInput id="confirm" name="confirm" autoComplete="new-password" placeholder={t.auth.register.confirmPlaceholder} showLabel={t.auth.login.showPassword} hideLabel={t.auth.login.hidePassword} invalid={!!fe("confirm")} />
          </Field>
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel={t.common.loading}>
          {t.auth.register.submit}
        </SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.register.haveAccount}{" "}
        <Link href={withLocale(locale, "/auth/login")} className="font-semibold text-brand-ink hover:underline">
          {t.auth.register.signIn}
        </Link>
      </p>
    </div>
  );
}
