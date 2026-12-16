"use client";

import { useActionState, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { LOCALES, LOCALE_META } from "@/lib/i18n";
import type { PlatformSettings } from "@/server/dal/settings.dal";
import { updatePlatformSettingsAction } from "./actions";

export function PlatformSettingsForm({ settings }: { settings: PlatformSettings }) {
  const { t } = useI18n();
  const s = t.admin.settings;
  const [state, action] = useActionState(updatePlatformSettingsAction, null);
  const [payments, setPayments] = useState(settings.paymentsEnabled);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values;
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  return (
    <form action={action} noValidate className="max-w-2xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">{s.platformTitle}</h2>
        <p className="mt-1 text-sm text-muted">{s.platformSubtitle}</p>
      </div>
      {state?.ok && <Alert tone="ok">{s.saved}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={s.name} htmlFor="pname" error={fe("name")} required>
          <Input id="pname" name="name" defaultValue={v?.name ?? settings.name} invalid={!!fe("name")} />
        </Field>
        <Field label={s.supportEmail} htmlFor="psupport" error={fe("supportEmail")} required>
          <Input id="psupport" name="supportEmail" type="email" defaultValue={v?.supportEmail ?? settings.supportEmail} invalid={!!fe("supportEmail")} />
        </Field>
        {payments ? (
          <Field label={s.commission} htmlFor="pcommission" error={fe("commission")} required>
            <Input id="pcommission" name="commission" type="number" min={0} max={100} step={1} defaultValue={v?.commission ?? settings.commission} invalid={!!fe("commission")} />
          </Field>
        ) : (
          <input type="hidden" name="commission" value={v?.commission ?? settings.commission} />
        )}
        <Field label={s.defaultLocale} htmlFor="plocale">
          <Select id="plocale" name="defaultLocale" defaultValue={v?.defaultLocale ?? settings.defaultLocale}>
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_META[l].native}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="rounded-xl border border-line/70 p-4">
        <h3 className="text-sm font-semibold text-ink">{s.payments}</h3>
        <p className="mt-1 max-w-xl text-[13px] text-muted">{s.paymentsHint}</p>
        <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm font-medium text-ink">
          <input type="checkbox" name="paymentsEnabled" checked={payments} onChange={(e) => setPayments(e.target.checked)} className="size-4 accent-[var(--primary)]" />
          {s.paymentsLabel}
        </label>
      </div>
      <SubmitButton size="lg" pendingLabel={t.common.saving}>
        {t.common.save}
      </SubmitButton>
    </form>
  );
}
