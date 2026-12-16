"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { RimCard } from "@/components/ui/RimCard";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { setDirectoryAction } from "./actions";
import { useTeamError } from "./useTeamError";

/** The senior teacher decides whether visitors see him in the public "our teachers" list. */
export function DirectoryToggle({ listed }: { listed: boolean }) {
  const { t, locale } = useI18n();
  const d = t.senior.settings.directory;
  const text = useTeamError();
  const [state, action] = useActionState(setDirectoryAction.bind(null, locale), null);
  return (
    <RimCard pad="lg">
      <h2 className="text-base font-semibold text-ink">{d.title}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">{d.hint}</p>
      <form action={action} className="mt-5 space-y-4">
        {state?.ok && <Alert tone="ok">{d.saved}</Alert>}
        {state && !state.ok && <Alert tone="bad">{text(state.error)}</Alert>}
        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-ink">
          <input type="checkbox" name="listed" defaultChecked={listed} className="size-4 accent-[var(--primary)]" />
          {d.label}
        </label>
        <SubmitButton pendingLabel={t.common.saving}>{d.save}</SubmitButton>
      </form>
    </RimCard>
  );
}
