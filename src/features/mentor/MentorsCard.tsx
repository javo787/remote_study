"use client";

import { UserMinus } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { SubmitButton } from "@/components/ui/SubmitButton";
import type { MentorDto } from "@/server/dal/broadcast.dal";
import { assignMentorAction, removeMentorAction } from "./actions";

/** Who sits with this class and starts its live lessons. Shown to the course's teacher (and admins). */
export function MentorsCard({ courseId, mentors }: { courseId: string; mentors: MentorDto[] }) {
  const { t, locale } = useI18n();
  const m = t.teacher.mentors;
  const [state, action] = useActionState(assignMentorAction.bind(null, locale, courseId), null);
  const [pending, start] = useTransition();
  const [removeError, setRemoveError] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const failed = state && !state.ok ? state : null;
  const code = failed?.fieldErrors?.email?.[0];
  const error = code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : failed && failed.error !== "invalid" ? (t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic) : null;

  return (
    <RimCard className="mb-6">
      <h2 className="text-sm font-semibold text-ink">{m.title}</h2>
      <p className="mt-1 max-w-xl text-[13px] text-muted">{m.hint}</p>
      {mentors.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{m.none}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {mentors.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{x.name}</p>
                <p className="truncate text-xs text-muted">{x.email}</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    setRemoveError(false);
                    const res = await removeMentorAction(locale, courseId, x.id);
                    if (!res.ok) setRemoveError(true);
                  })
                }
              >
                <UserMinus className="size-3.5" aria-hidden="true" />
                {m.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {removeError && <p role="alert" className="mt-2 text-xs text-[var(--st-bad-fg)]">{t.auth.errors.generic}</p>}
      <form ref={formRef} action={action} className="mt-4 flex flex-wrap items-start gap-2" noValidate>
        <div className="min-w-56 flex-1">
          <Input name="email" type="email" inputMode="email" autoComplete="off" placeholder={m.placeholder} aria-label={m.placeholder} invalid={!!error} defaultValue={failed?.values?.email} />
          {error && <p role="alert" className="mt-1.5 text-xs text-[var(--st-bad-fg)]">{error}</p>}
        </div>
        <SubmitButton pendingLabel={t.common.saving}>{m.add}</SubmitButton>
      </form>
    </RimCard>
  );
}
