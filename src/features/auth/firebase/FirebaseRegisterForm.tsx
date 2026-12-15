"use client";

import { LoaderCircle, Mail, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Form";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { fieldErrors } from "@/lib/form";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { withLocale } from "@/lib/i18n";
import { PasswordInput } from "../PasswordInput";
import { registerSchema } from "../schema";
import { registerWithEmail, signInWithApple, signInWithGoogle } from "./client";
import { AppleButton, GoogleButton, OrDivider } from "./SocialButtons";
import { useFirebaseFlow } from "./useFirebaseFlow";

export function FirebaseRegisterForm({ config, defaultRole = "student" }: { config: FirebaseWebConfig; defaultRole?: "student" | "teacher" }) {
  const { t, locale, run, finish, error, setError, errorText, loading } = useFirebaseFlow(config);
  const [role, setRole] = useState<"student" | "teacher">(defaultRole);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const fe = (key: string) => {
    const code = fields[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = registerSchema.safeParse({ ...Object.fromEntries(new FormData(e.currentTarget)), role });
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error));
      setError("invalid");
      return;
    }
    setFields({});
    const { firstName, lastName, email, password } = parsed.data;
    const name = `${firstName} ${lastName}`;
    run(async () => finish(await registerWithEmail(config, locale, { name, email, password }), { role: parsed.data.role, name }));
  };

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-ink">{t.auth.register.title}</h1>
      <p className="mt-2 text-muted">{t.auth.register.subtitle}</p>

      <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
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
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                {r === "student" ? t.auth.register.learn : t.auth.register.teach}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-3">
          <GoogleButton label={t.auth.social.google} disabled={loading} onClick={() => run(async () => finish(await signInWithGoogle(config, locale), { role }))} />
          <AppleButton label={t.auth.social.apple} disabled={loading} onClick={() => run(async () => finish(await signInWithApple(config, locale), { role }))} />
        </div>
        <OrDivider label={t.auth.social.or} />

        {errorText && error !== "invalid" && <Alert tone="bad">{errorText}</Alert>}
        {error === "invalid" && <Alert tone="bad">{t.auth.errors.invalid}</Alert>}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t.auth.register.firstName} htmlFor="firstName" error={fe("firstName")} required>
            <Input id="firstName" name="firstName" autoComplete="given-name" icon={<User />} placeholder={t.auth.register.firstNamePlaceholder} invalid={!!fe("firstName")} />
          </Field>
          <Field label={t.auth.register.lastName} htmlFor="lastName" error={fe("lastName")} required>
            <Input id="lastName" name="lastName" autoComplete="family-name" icon={<User />} placeholder={t.auth.register.lastNamePlaceholder} invalid={!!fe("lastName")} />
          </Field>
        </div>
        <Field label={t.auth.login.email} htmlFor="email" error={fe("email")} required>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" icon={<Mail />} placeholder={t.auth.login.emailPlaceholder} invalid={!!fe("email")} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t.auth.login.password} htmlFor="password" error={fe("password")} hint={t.auth.register.passwordHint} required>
            <PasswordInput id="password" name="password" autoComplete="new-password" placeholder={t.auth.login.passwordPlaceholder} showLabel={t.auth.login.showPassword} hideLabel={t.auth.login.hidePassword} invalid={!!fe("password")} />
          </Field>
          <Field label={t.auth.register.confirm} htmlFor="confirm" error={fe("confirm")} required>
            <PasswordInput id="confirm" name="confirm" autoComplete="new-password" placeholder={t.auth.register.confirmPlaceholder} showLabel={t.auth.login.showPassword} hideLabel={t.auth.login.hidePassword} invalid={!!fe("confirm")} />
          </Field>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading} aria-busy={loading}>
          {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {loading ? t.common.loading : t.auth.register.submit}
        </Button>
        <p className="text-center text-xs text-muted">{t.auth.register.verifyNote}</p>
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
