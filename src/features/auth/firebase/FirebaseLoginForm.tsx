"use client";

import { LoaderCircle, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Form";
import Link from "@/components/ui/Link";
import { fieldErrors } from "@/lib/form";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { withLocale } from "@/lib/i18n";
import { PasswordInput } from "../PasswordInput";
import { loginSchema } from "../schema";
import { signInWithApple, signInWithEmail, signInWithGoogle } from "./client";
import { AppleButton, GoogleButton, OrDivider } from "./SocialButtons";
import { useFirebaseFlow } from "./useFirebaseFlow";

export function FirebaseLoginForm({ config, next }: { config: FirebaseWebConfig; next?: string }) {
  const { t, locale, run, finish, error, setError, errorText, loading } = useFirebaseFlow(config, next);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const fe = (key: string) => {
    const code = fields[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = loginSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error));
      setError("invalid");
      return;
    }
    setFields({});
    run(async () => finish(await signInWithEmail(config, locale, parsed.data.email, parsed.data.password)));
  };

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.login.title}</h1>
      <p className="mt-2 text-muted">{t.auth.login.subtitle}</p>

      <div className="mt-8">
        <div className="space-y-3">
          <GoogleButton label={t.auth.social.google} disabled={loading} onClick={() => run(async () => finish(await signInWithGoogle(config, locale)))} />
          <AppleButton label={t.auth.social.apple} disabled={loading} onClick={() => run(async () => finish(await signInWithApple(config, locale)))} />
        </div>
        <OrDivider label={t.auth.social.or} />
      </div>

      <form onSubmit={submit} className="space-y-5" noValidate>
        {errorText && error !== "invalid" && <Alert tone="bad">{errorText}</Alert>}
        {error === "invalid" && <Alert tone="bad">{t.auth.errors.invalid}</Alert>}
        <Field label={t.auth.login.email} htmlFor="email" error={fe("email")} required>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" placeholder={t.auth.login.emailPlaceholder} icon={<Mail />} invalid={!!fe("email")} required />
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
            required
          />
        </Field>
        <div className="flex justify-end">
          <Link href={withLocale(locale, "/auth/forgot-password")} className="text-sm font-semibold text-brand-ink hover:underline">
            {t.auth.login.forgot}
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading} aria-busy={loading}>
          {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {loading ? t.common.loading : t.auth.login.submit}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.login.noAccount}{" "}
        <Link href={withLocale(locale, "/auth/register")} className="font-semibold text-brand-ink hover:underline">
          {t.auth.login.create}
        </Link>
      </p>
    </div>
  );
}
