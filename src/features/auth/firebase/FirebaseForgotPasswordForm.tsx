"use client";

import { ArrowLeft, LoaderCircle, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Form";
import Link from "@/components/ui/Link";
import { fieldErrors } from "@/lib/form";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { withLocale } from "@/lib/i18n";
import { forgotSchema } from "../schema";
import { sendResetEmail } from "./client";
import { useFirebaseFlow } from "./useFirebaseFlow";

export function FirebaseForgotPasswordForm({ config }: { config: FirebaseWebConfig }) {
  const { t, locale, run, errorText, setError, loading } = useFirebaseFlow(config);
  const [sent, setSent] = useState(false);
  const [emailCode, setEmailCode] = useState<string>();
  const emailError = emailCode ? (t.auth.errors[emailCode as keyof typeof t.auth.errors] ?? emailCode) : undefined;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = forgotSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      setEmailCode(fieldErrors(parsed.error).email?.[0]);
      return;
    }
    setEmailCode(undefined);
    setError(null);
    run(
      async () => {
        await sendResetEmail(config, locale, parsed.data.email);
        setSent(true);
      },
      // Same answer whether or not the address has an account (no account enumeration).
      (code) => {
        if (code !== "auth/user-not-found") return false;
        setSent(true);
        return true;
      },
    );
  };

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.forgot.title}</h1>
      <p className="mt-2 text-muted">{t.auth.forgot.subtitle}</p>

      {sent ? (
        <div className="mt-8">
          <Alert tone="ok">{t.auth.forgot.sent}</Alert>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
          {errorText && <Alert tone="bad">{errorText}</Alert>}
          <Field label={t.auth.login.email} htmlFor="email" error={emailError} required>
            <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" icon={<Mail />} placeholder={t.auth.login.emailPlaceholder} invalid={!!emailError} />
          </Field>
          <Button type="submit" size="lg" className="w-full" disabled={loading} aria-busy={loading}>
            {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {loading ? t.common.loading : t.auth.forgot.submit}
          </Button>
        </form>
      )}

      <Link href={withLocale(locale, "/auth/login")} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {t.auth.forgot.back}
      </Link>
    </div>
  );
}
