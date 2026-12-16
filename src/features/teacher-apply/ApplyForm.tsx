"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { applyToTeachAction } from "./actions";

/** The application a student sends to become a teacher. */
export function ApplyForm() {
  const { t, locale } = useI18n();
  const a = t.teacherApply;
  const [state, action] = useActionState(applyToTeachAction.bind(null, locale), null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? {};
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  return (
    <form action={action} className="space-y-5" noValidate>
      {failed && failed.error !== "invalid" && <Alert tone="bad">{a.errors[failed.error as keyof typeof a.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={a.about} htmlFor="ta-about" hint={a.aboutHint} error={fe("about")} required>
        <Textarea id="ta-about" name="about" rows={6} maxLength={1500} defaultValue={v.about} invalid={!!fe("about")} />
      </Field>
      <Field label={a.contact} htmlFor="ta-contact" error={fe("contact")} required>
        <Input id="ta-contact" name="contact" maxLength={120} autoComplete="tel" placeholder="+992 …  /  @telegram" defaultValue={v.contact} invalid={!!fe("contact")} />
      </Field>
      <SubmitButton pendingLabel={t.common.saving}>{a.submit}</SubmitButton>
    </form>
  );
}
