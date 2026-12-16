"use client";

import { Check, X } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Form";
import { ModalButton } from "@/components/ui/Modal";
import { decideApplicationAction } from "./actions";

function RejectBody({ userId, close }: { userId: string; close: () => void }) {
  const { t, locale } = useI18n();
  const [note, setNote] = useState("");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await decideApplicationAction(userId, locale, "reject", note);
      if (res.ok) close();
      else setError(true);
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="bad">{t.auth.errors.generic}</Alert>}
      <Field label={t.teacherApply.admin.reason} htmlFor={`reject-${userId}`} hint={t.teacherApply.admin.reasonHint}>
        <Textarea id={`reject-${userId}`} rows={4} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.teacherApply.admin.reasonPlaceholder} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          {t.common.cancel}
        </Button>
        <Button type="submit" variant="danger" disabled={pending}>
          {t.teacherApply.admin.confirmReject}
        </Button>
      </div>
    </form>
  );
}

/** Approve turns the student into a teacher at once; reject asks for a reason the applicant will read. */
export function DecideButtons({ userId, name }: { userId: string; name: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await decideApplicationAction(userId, locale, "approve");
            setError(!res.ok);
          })
        }
      >
        <Check className="size-4" aria-hidden="true" />
        {t.teacherApply.admin.approve}
      </Button>
      <ModalButton label={t.teacherApply.admin.reject} title={`${t.teacherApply.admin.reject}: ${name}`} closeLabel={t.common.close} variant="outline" size="md" icon={<X className="size-4" aria-hidden="true" />}>
        {(close) => <RejectBody userId={userId} close={close} />}
      </ModalButton>
      {error && (
        <span role="alert" className="text-xs text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </span>
      )}
    </div>
  );
}
