"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { PasswordInput } from "@/features/auth/PasswordInput";
import { changeFirebasePassword } from "@/features/auth/firebase/client";
import { errorCode } from "@/features/auth/firebase/useFirebaseFlow";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Form";
import { fieldErrors } from "@/lib/form";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { passwordSchema } from "./schema";

/** Password change for Firebase accounts: re-authenticates against Firebase, then updates the password there. */
export function FirebaseSecurityForm({ config, email }: { config: FirebaseWebConfig; email: string }) {
  const { t, locale } = useI18n();
  const s = t.settings.security;
  const [pending, startTransition] = useTransition();
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [status, setStatus] = useState<"idle" | "done" | string>("idle");
  const fe = (key: string) => {
    const code = fields[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  const labels = { showLabel: t.auth.login.showPassword, hideLabel: t.auth.login.hidePassword };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const parsed = passwordSchema.safeParse(Object.fromEntries(new FormData(form)));
    setStatus("idle");
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error));
      return;
    }
    setFields({});
    startTransition(async () => {
      try {
        await changeFirebasePassword(config, locale, email, parsed.data.current, parsed.data.next);
        form.reset();
        setStatus("done");
      } catch (err) {
        const code = errorCode(err);
        if (["auth/invalid-credential", "auth/wrong-password", "auth/invalid-login-credentials"].includes(code)) setFields({ current: ["wrongPassword"] });
        else setStatus(code === "auth/weak-password" ? "passwordShort" : code === "auth/too-many-requests" ? "tooMany" : code === "auth/network-request-failed" ? "network" : "generic");
      }
    });
  };

  const errors = t.auth.errors as Record<string, string>;
  return (
    <form onSubmit={submit} noValidate className="max-w-xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">{s.title}</h2>
        <p className="mt-1 text-sm text-muted">{s.subtitle}</p>
      </div>
      {status === "done" && <Alert tone="ok">{s.updated}</Alert>}
      {status !== "idle" && status !== "done" && <Alert tone="bad">{errors[status] ?? t.auth.errors.generic}</Alert>}
      <Field label={s.current} htmlFor="current" error={fe("current")} required>
        <PasswordInput id="current" name="current" autoComplete="current-password" invalid={!!fe("current")} {...labels} />
      </Field>
      <Field label={s.next} htmlFor="next" error={fe("next")} hint={t.auth.register.passwordHint} required>
        <PasswordInput id="next" name="next" autoComplete="new-password" invalid={!!fe("next")} {...labels} />
      </Field>
      <Field label={s.confirm} htmlFor="confirm" error={fe("confirm")} required>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={!!fe("confirm")} {...labels} />
      </Field>
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? t.common.saving : s.submit}
      </Button>
      <p className="text-xs text-muted">{s.googleNote}</p>
    </form>
  );
}
