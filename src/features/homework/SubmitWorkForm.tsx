"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { submitWorkAction } from "./actions";

/** The student's hand-in form: a written answer and/or a link. Handing in again replaces the earlier version until it is graded. */
export function SubmitWorkForm({ assignmentId, answer, link, again }: { assignmentId: string; answer?: string; link?: string; again: boolean }) {
  const { t, locale } = useI18n();
  const h = t.homework;
  const [state, action] = useActionState(submitWorkAction.bind(null, assignmentId, locale), null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? { answer: answer ?? "", link: link ?? "" };
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.ok && <Alert tone="ok">{h.handedIn}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{h.errors[failed.error as keyof typeof h.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={h.answer} htmlFor="hw-answer" hint={h.answerHint} error={fe("answer")}>
        <Textarea id="hw-answer" name="answer" rows={7} maxLength={5000} defaultValue={v.answer} invalid={!!fe("answer")} />
      </Field>
      <Field label={h.link} htmlFor="hw-link" hint={h.linkHint} error={fe("link")}>
        <Input id="hw-link" name="link" type="url" inputMode="url" maxLength={500} placeholder="https://" defaultValue={v.link} invalid={!!fe("link")} />
      </Field>
      <SubmitButton pendingLabel={t.common.saving}>{again ? h.turnInAgain : h.turnIn}</SubmitButton>
    </form>
  );
}
