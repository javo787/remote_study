"use client";

import { useActionState, useEffect, useRef } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Select } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { currencyLabel } from "@/lib/date";
import type { ResaleSourceDto } from "@/server/dal/resale.dal";
import { createGroupAction } from "./actions";
import { useTeamError } from "./useTeamError";

/** Makes a new group (a hub room, a class) from a published course of the senior teacher or his team. */
export function ResaleForm({ sources, showPrice }: { sources: ResaleSourceDto[]; showPrice: boolean }) {
  const { t, locale } = useI18n();
  const f = t.senior.resale.form;
  const text = useTeamError();
  const [state, action] = useActionState(createGroupAction.bind(null, locale), null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const failed = state && !state.ok ? state : null;
  const field = (name: string) => (failed?.fieldErrors?.[name]?.[0] ? text(failed.fieldErrors[name]![0]) : undefined);
  const general = failed && failed.error !== "invalid" ? text(failed.error) : null;

  return (
    <RimCard className="mb-6">
      <h2 className="text-sm font-semibold text-ink">{f.title}</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">{f.hint}</p>
      {sources.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{f.noSources}</p>
      ) : (
        <form ref={formRef} action={action} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
          {general && <div className="sm:col-span-2"><Alert tone="bad">{general}</Alert></div>}
          <Field label={f.source} htmlFor="sourceId" error={field("sourceId")} className="sm:col-span-2" required>
            <Select id="sourceId" name="sourceId" defaultValue={failed?.values?.sourceId ?? ""} invalid={!!field("sourceId")}>
              <option value="" disabled>{f.sourcePlaceholder}</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} · {s.teacherName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={f.name} htmlFor="groupName" error={field("groupName")} required>
            <Input id="groupName" name="groupName" maxLength={60} autoComplete="off" placeholder={f.namePlaceholder} defaultValue={failed?.values?.groupName} invalid={!!field("groupName")} />
          </Field>
          {showPrice && (
            <Field label={`${f.price}, ${currencyLabel(locale)}`} htmlFor="price" error={field("price")} required>
              <Input id="price" name="price" inputMode="numeric" autoComplete="off" placeholder="0" defaultValue={failed?.values?.price} invalid={!!field("price")} />
            </Field>
          )}
          <div className="sm:col-span-2">
            <SubmitButton pendingLabel={t.common.saving}>{f.create}</SubmitButton>
          </div>
        </form>
      )}
    </RimCard>
  );
}
