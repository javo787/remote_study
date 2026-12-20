"use client";

import { GraduationCap, Plus } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Form";
import { ModalButton } from "@/components/ui/Modal";
import { RimCard } from "@/components/ui/RimCard";
import { fmt } from "@/lib/i18n";
import { joinCourseAction, startAttemptAction } from "./actions";
import { useErrorText } from "./useErrorText";

function useJoinCourse() {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    start(async () => {
      const res = await joinCourseAction(locale, code);
      if (res.ok) {
        setCode("");
        setMessage({ ok: true, text: fmt(t.tests.student.joined, { course: res.data!.courseTitle }) });
      } else setMessage({ ok: false, text: errorText(res.error) });
    });
  };
  return { code, setCode, message, pending, submit };
}

function JoinFields({ join }: { join: ReturnType<typeof useJoinCourse> }) {
  const { t } = useI18n();
  const s = t.tests.student;
  return (
    <form onSubmit={join.submit} className="flex w-full flex-col gap-3 sm:flex-row">
      <div className="min-w-0 flex-1">
        <Input aria-label={s.joinHint} placeholder={s.joinHint} value={join.code} maxLength={16} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => join.setCode(e.target.value.toUpperCase())} />
      </div>
      <Button type="submit" disabled={join.pending || !join.code.trim()}>{s.joinButton}</Button>
    </form>
  );
}

/**
 * The first step of a student who is on no course: the whole page is about entering the code. Once on a course the
 * card goes away. It stays mounted either way, so the "you joined" note survives the page refreshing itself.
 */
export function JoinCourseCard({ enrolled }: { enrolled: boolean }) {
  const { t } = useI18n();
  const s = t.tests.student;
  const join = useJoinCourse();

  if (enrolled) return join.message?.ok ? <Alert tone="ok" className="mb-6">{join.message.text}</Alert> : null;
  return (
    <RimCard>
      <EmptyState icon={<GraduationCap />} title={s.join}>
        {s.joinBody}
      </EmptyState>
      <div className="mx-auto -mt-8 max-w-md space-y-3 pb-8">
        <JoinFields join={join} />
        {join.message && !join.message.ok && <Alert tone="bad">{join.message.text}</Alert>}
      </div>
    </RimCard>
  );
}

function JoinAnother() {
  const join = useJoinCourse();
  return (
    <div className="space-y-3">
      <JoinFields join={join} />
      {join.message && <Alert tone={join.message.ok ? "ok" : "bad"}>{join.message.text}</Alert>}
    </div>
  );
}

/** For a student already on a course: a quiet button in the page header, the field only when asked for. */
export function JoinCourseButton() {
  const { t } = useI18n();
  const s = t.tests.student;
  return (
    <ModalButton label={s.addCourse} title={s.join} description={s.joinBody} closeLabel={t.common.close} variant="outline" icon={<Plus className="size-4" aria-hidden="true" />}>
      <JoinAnother />
    </ModalButton>
  );
}

/** `label`: another word for the button, e.g. "Try again" on a retake. */
export function StartButton({ testId, label }: { testId: string; label?: string }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await startAttemptAction(locale, testId);
            if (!res.ok) setError(errorText(res.error));
          })
        }
      >
        {label ?? t.tests.student.start}
      </Button>
      {error && <Alert tone="bad" className="mt-3">{error}</Alert>}
    </>
  );
}
