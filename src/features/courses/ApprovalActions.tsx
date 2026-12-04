"use client";

import { Check, X } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Form";
import { ModalButton } from "@/components/ui/Modal";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { approveCourseAction, rejectCourseAction } from "./approval-actions";

function RejectForm({ courseId, close }: { courseId: string; close: () => void }) {
  const { t, locale } = useI18n();
  const a = t.admin.approvals;
  const [state, action] = useActionState(rejectCourseAction.bind(null, courseId, locale), null);
  const failed = state && !state.ok ? state : null;
  const code = failed?.fieldErrors?.reason?.[0];

  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="space-y-4" noValidate>
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={a.reason} htmlFor={`reason-${courseId}`} error={code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined} required>
        <Textarea id={`reason-${courseId}`} name="reason" rows={4} placeholder={a.reasonPlaceholder} defaultValue={failed?.values?.reason} invalid={!!code} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          {t.common.cancel}
        </Button>
        <SubmitButton variant="danger" pendingLabel={t.common.saving}>
          {a.confirmReject}
        </SubmitButton>
      </div>
    </form>
  );
}

export function ApprovalActions({ courseId, title }: { courseId: string; title: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await approveCourseAction(courseId, locale);
            setError(!res.ok);
          })
        }
      >
        <Check className="size-4" aria-hidden="true" />
        {t.admin.approvals.approve}
      </Button>
      <ModalButton label={t.admin.approvals.reject} title={`${t.admin.approvals.reject}: ${title}`} closeLabel={t.common.close} variant="outline" size="md" icon={<X className="size-4" aria-hidden="true" />}>
        {(close) => <RejectForm courseId={courseId} close={close} />}
      </ModalButton>
      {error && (
        <span role="alert" className="text-xs font-medium text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </span>
      )}
    </div>
  );
}
