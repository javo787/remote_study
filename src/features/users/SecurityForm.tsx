"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { PasswordInput } from "@/features/auth/PasswordInput";
import { Alert } from "@/components/ui/Alert";
import { Field } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { changePasswordAction } from "./actions";

export function SecurityForm() {
  const { t } = useI18n();
  const s = t.settings.security;
  const [state, action] = useActionState(changePasswordAction, null);
  const failed = state && !state.ok ? state : null;
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  const labels = { showLabel: t.auth.login.showPassword, hideLabel: t.auth.login.hidePassword };

  return (
    <form action={action} noValidate className="max-w-xl space-y-5" key={state?.ok ? "done" : "form"}>
      <div>
        <h2 className="text-lg font-semibold text-ink">{s.title}</h2>
        <p className="mt-1 text-sm text-muted">{s.subtitle}</p>
      </div>
      {state?.ok && <Alert tone="ok">{s.updated}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={s.current} htmlFor="current" error={fe("current")} required>
        <PasswordInput id="current" name="current" autoComplete="current-password" invalid={!!fe("current")} {...labels} />
      </Field>
      <Field label={s.next} htmlFor="next" error={fe("next")} hint={t.auth.register.passwordHint} required>
        <PasswordInput id="next" name="next" autoComplete="new-password" invalid={!!fe("next")} {...labels} />
      </Field>
      <Field label={s.confirm} htmlFor="confirm" error={fe("confirm")} required>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={!!fe("confirm")} {...labels} />
      </Field>
      <SubmitButton size="lg" pendingLabel={t.common.saving}>
        {s.submit}
      </SubmitButton>
    </form>
  );
}
