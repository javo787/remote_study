"use client";

import { ArrowLeft, Mail } from "lucide-react";
import Link from "@/components/ui/Link";
import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { withLocale } from "@/lib/i18n";
import { forgotPasswordAction } from "./actions";

export function ForgotPasswordForm() {
  const { t, locale } = useI18n();
  const [state, action] = useActionState(forgotPasswordAction, null);
  const failed = state && !state.ok ? state : null;
  const codeErr = failed?.fieldErrors?.email?.[0];
  const emailError = codeErr ? (t.auth.errors[codeErr as keyof typeof t.auth.errors] ?? codeErr) : undefined;

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.forgot.title}</h1>
      <p className="mt-2 text-muted">{t.auth.forgot.subtitle}</p>

      {state?.ok ? (
        <div className="mt-8">
          <Alert tone="ok">{t.auth.forgot.sent}</Alert>
        </div>
      ) : (
        <form action={action} className="mt-8 space-y-5" noValidate>
          <Field label={t.auth.login.email} htmlFor="email" error={emailError} required>
            <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" icon={<Mail />} placeholder={t.auth.login.emailPlaceholder} defaultValue={failed?.values?.email} invalid={!!emailError} />
          </Field>
          <SubmitButton size="lg" className="w-full" pendingLabel={t.common.loading}>
            {t.auth.forgot.submit}
          </SubmitButton>
        </form>
      )}

      <Link href={withLocale(locale, "/auth/login")} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {t.auth.forgot.back}
      </Link>
    </div>
  );
}
