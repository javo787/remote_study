"use client";

import { Mail } from "lucide-react";
import Link from "@/components/ui/Link";
import { useActionState, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { fmt, withLocale } from "@/lib/i18n";
import type { Role } from "@/types";
import { loginAction } from "./actions";
import { PasswordInput } from "./PasswordInput";

interface Demo {
  password: string;
  accounts: Array<{ role: Role; email: string }>;
}

export function LoginForm({ next, demo }: { next?: string; demo?: Demo }) {
  const { t, locale } = useI18n();
  const [state, action] = useActionState(loginAction.bind(null, locale, next), null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const failed = state && !state.ok ? state : null;
  const errorText =
    failed &&
    (failed.error === "invalidCredentials"
      ? t.auth.login.invalid
      : failed.error === "suspended"
        ? t.auth.login.suspended
        : failed.error === "invalid"
          ? t.auth.errors.invalid
          : failed.error === "tooMany"
            ? t.auth.errors.tooMany
            : t.auth.errors.generic);
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.login.title}</h1>
      <p className="mt-2 text-muted">{t.auth.login.subtitle}</p>

      <form action={action} className="mt-8 space-y-5" noValidate>
        {errorText && <Alert tone="bad">{errorText}</Alert>}
        <Field label={t.auth.login.email} htmlFor="email" error={fe("email")} required>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder={t.auth.login.emailPlaceholder}
            icon={<Mail />}
            invalid={!!fe("email")}
            value={email || (failed?.values?.email ?? "")}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field label={t.auth.login.password} htmlFor="password" error={fe("password")} required>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            placeholder={t.auth.login.passwordPlaceholder}
            showLabel={t.auth.login.showPassword}
            hideLabel={t.auth.login.hidePassword}
            invalid={!!fe("password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <div className="flex justify-end">
          <Link href={withLocale(locale, "/auth/forgot-password")} className="text-sm font-semibold text-brand-ink hover:underline">
            {t.auth.login.forgot}
          </Link>
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel={t.common.loading}>
          {t.auth.login.submit}
        </SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.login.noAccount}{" "}
        <Link href={withLocale(locale, "/auth/register")} className="font-semibold text-brand-ink hover:underline">
          {t.auth.login.create}
        </Link>
      </p>

      {demo && (
        <div className="mt-8 rounded-2xl bg-raised p-4">
          <p className="text-sm font-semibold text-ink">{t.auth.login.demoTitle}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {demo.accounts.map((a) => (
              <button
                key={a.role}
                type="button"
                onClick={() => {
                  setEmail(a.email);
                  setPassword(demo.password);
                }}
                className="rounded-full bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-ink-2 ring-1 ring-line transition hover:text-brand-ink hover:ring-brand/40"
              >
                {t.common.roles[a.role]}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">{fmt(t.auth.login.demoHint, { pw: demo.password })}</p>
        </div>
      )}
    </div>
  );
}
