"use client";

import { Ban, Link2, Lock } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Form";
import { ModalButton } from "@/components/ui/Modal";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { cancelSessionAction, closeAssignmentAction, createAssignmentAction, createSessionAction, setSessionLinkAction } from "./actions";

interface Option {
  id: string;
  title: string;
}

function useFieldError(state: { ok: false; fieldErrors?: Record<string, string[]> } | null) {
  const { t } = useI18n();
  return (key: string) => {
    const code = state?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
}

/** Closes the surrounding dialog once the action succeeds. */
function CloseOnSuccess({ ok, close }: { ok: boolean; close: () => void }) {
  useEffect(() => {
    if (ok) close();
  }, [ok, close]);
  return null;
}

function SessionFormBody({ courses, today, close }: { courses: Option[]; today: string; close: () => void }) {
  const { t, locale } = useI18n();
  const s = t.teacher.schedule.new;
  const [state, action] = useActionState(createSessionAction.bind(null, locale), null);
  const failed = state && !state.ok ? state : null;
  const fe = useFieldError(failed);
  const v = failed?.values ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <CloseOnSuccess ok={!!state?.ok} close={close} />
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={s.course} htmlFor="s-course" error={fe("courseId")} required>
        <Select id="s-course" name="courseId" defaultValue={v.courseId ?? courses[0]?.id} invalid={!!fe("courseId")}>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={s.sessionTitle} htmlFor="s-title" error={fe("title")} required>
        <Input id="s-title" name="title" defaultValue={v.title} invalid={!!fe("title")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={s.date} htmlFor="s-date" error={fe("date")} required>
          <Input id="s-date" name="date" type="date" defaultValue={v.date ?? today} min={today} invalid={!!fe("date")} />
        </Field>
        <Field label={s.time} htmlFor="s-time" error={fe("time")} required>
          <Input id="s-time" name="time" type="time" defaultValue={v.time ?? "10:00"} invalid={!!fe("time")} />
        </Field>
        <Field label={s.duration} htmlFor="s-duration" error={fe("durationMin")} required>
          <Input id="s-duration" name="durationMin" type="number" min={15} max={480} step={5} defaultValue={v.durationMin ?? "60"} invalid={!!fe("durationMin")} />
        </Field>
      </div>
      <Field label={t.teacher.schedule.meetingUrl} htmlFor="s-link" error={fe("meetingUrl")} hint={t.teacher.schedule.meetingUrlHint}>
        <Input id="s-link" name="meetingUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://meet.google.com/abc-defg-hij" defaultValue={v.meetingUrl} invalid={!!fe("meetingUrl")} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={close}>
          {t.common.cancel}
        </Button>
        <SubmitButton pendingLabel={t.common.saving}>{s.submit}</SubmitButton>
      </div>
    </form>
  );
}

export function NewSessionModal({ courses, today }: { courses: Option[]; today: string }) {
  const { t } = useI18n();
  return (
    <ModalButton label={t.teacher.schedule.add} title={t.teacher.schedule.new.title} closeLabel={t.common.close} variant="solid" size="md">
      {(close) => <SessionFormBody courses={courses} today={today} close={close} />}
    </ModalButton>
  );
}

function LinkFormBody({ id, current, close }: { id: string; current: string; close: () => void }) {
  const { t, locale } = useI18n();
  const l = t.teacher.schedule.link;
  const [state, action] = useActionState(setSessionLinkAction.bind(null, id, locale), null);
  const failed = state && !state.ok ? state : null;
  const fe = useFieldError(failed);
  return (
    <form action={action} className="space-y-4" noValidate>
      <CloseOnSuccess ok={!!state?.ok} close={close} />
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={t.teacher.schedule.meetingUrl} htmlFor={`l-${id}`} error={fe("meetingUrl")} hint={t.teacher.schedule.meetingUrlHint}>
        <Input id={`l-${id}`} name="meetingUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://meet.google.com/abc-defg-hij" defaultValue={failed?.values?.meetingUrl ?? current} invalid={!!fe("meetingUrl")} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={close}>
          {t.common.cancel}
        </Button>
        <SubmitButton pendingLabel={t.common.saving}>{l.save}</SubmitButton>
      </div>
    </form>
  );
}

/** Teachers see and change the address; it is rendered only on their own schedule page. */
export function SessionLinkModal({ id, current }: { id: string; current: string }) {
  const { t } = useI18n();
  const l = t.teacher.schedule.link;
  return (
    <ModalButton label={current ? l.edit : l.add} title={l.title} description={l.hint} closeLabel={t.common.close} variant="ghost" size="sm" icon={<Link2 className="size-3.5" aria-hidden="true" />}>
      {(close) => <LinkFormBody id={id} current={current} close={close} />}
    </ModalButton>
  );
}

function AssignmentFormBody({ courses, today, close }: { courses: Option[]; today: string; close: () => void }) {
  const { t, locale } = useI18n();
  const a = t.teacher.assignments.new;
  const [state, action] = useActionState(createAssignmentAction.bind(null, locale), null);
  const failed = state && !state.ok ? state : null;
  const fe = useFieldError(failed);
  const v = failed?.values ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <CloseOnSuccess ok={!!state?.ok} close={close} />
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={a.course} htmlFor="a-course" error={fe("courseId")} required>
        <Select id="a-course" name="courseId" defaultValue={v.courseId ?? courses[0]?.id} invalid={!!fe("courseId")}>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={a.name} htmlFor="a-title" error={fe("title")} required>
        <Input id="a-title" name="title" defaultValue={v.title} invalid={!!fe("title")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={a.due} htmlFor="a-date" error={fe("date")} required>
          <Input id="a-date" name="date" type="date" defaultValue={v.date ?? today} min={today} invalid={!!fe("date")} />
        </Field>
        <Field label={a.max} htmlFor="a-max" error={fe("maxScore")} required>
          <Input id="a-max" name="maxScore" type="number" min={1} max={1000} defaultValue={v.maxScore ?? "100"} invalid={!!fe("maxScore")} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={close}>
          {t.common.cancel}
        </Button>
        <SubmitButton pendingLabel={t.common.saving}>{a.submit}</SubmitButton>
      </div>
    </form>
  );
}

export function NewAssignmentModal({ courses, today }: { courses: Option[]; today: string }) {
  const { t } = useI18n();
  return (
    <ModalButton label={t.teacher.assignments.add} title={t.teacher.assignments.new.title} closeLabel={t.common.close} variant="solid" size="md">
      {(close) => <AssignmentFormBody courses={courses} today={today} close={close} />}
    </ModalButton>
  );
}

/** Row action with an inline confirm step so a stray click cannot cancel a class. */
function ConfirmAction({ label, confirmLabel, icon, run }: { label: string; confirmLabel: string; icon: React.ReactNode; run: () => Promise<{ ok: boolean }> }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);

  if (!asking) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
        {icon}
        {label}
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <Button
        size="sm"
        variant="danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await run();
            if (!res.ok) setError(true);
            setAsking(false);
          })
        }
      >
        {confirmLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
        {t.common.cancel}
      </Button>
      {error && <span role="alert" className="text-xs text-[var(--st-bad-fg)]">{t.auth.errors.generic}</span>}
    </span>
  );
}

export function CancelSessionButton({ id }: { id: string }) {
  const { t, locale } = useI18n();
  return <ConfirmAction label={t.teacher.schedule.cancel} confirmLabel={t.common.confirm} icon={<Ban className="size-3.5" aria-hidden="true" />} run={() => cancelSessionAction(id, locale)} />;
}

export function CloseAssignmentButton({ id }: { id: string }) {
  const { t, locale } = useI18n();
  return <ConfirmAction label={t.teacher.assignments.close} confirmLabel={t.common.confirm} icon={<Lock className="size-3.5" aria-hidden="true" />} run={() => closeAssignmentAction(id, locale)} />;
}
