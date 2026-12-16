"use client";

import { useActionState, useEffect, useRef } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Input } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addMemberAction } from "./actions";
import { useTeamError } from "./useTeamError";

/** Adds a teacher or mentor, found by email, to the senior teacher's team. */
export function AddMemberForm() {
  const { t, locale } = useI18n();
  const a = t.senior.team.add;
  const text = useTeamError();
  const [state, action] = useActionState(addMemberAction.bind(null, locale), null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const failed = state && !state.ok ? state : null;
  const error = failed ? text(failed.fieldErrors?.email?.[0] ?? failed.error) : null;

  return (
    <RimCard className="mb-6">
      <h2 className="text-sm font-semibold text-ink">{a.title}</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">{a.hint}</p>
      <form ref={formRef} action={action} className="mt-4 flex flex-wrap items-start gap-2" noValidate>
        <div className="min-w-56 flex-1">
          <Input name="email" type="email" inputMode="email" autoComplete="off" placeholder={a.placeholder} aria-label={a.placeholder} invalid={!!error} defaultValue={failed?.values?.email} />
          {error && <p role="alert" className="mt-1.5 text-xs text-[var(--st-bad-fg)]">{error}</p>}
        </div>
        <SubmitButton pendingLabel={t.common.saving}>{a.button}</SubmitButton>
      </form>
    </RimCard>
  );
}
