"use client";

import { Archive, ArchiveRestore, Pencil, Plus, X } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Form";
import { ModalButton } from "@/components/ui/Modal";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { archiveHubAction, assignCourseAction, assignMentorAction, createHubAction, updateHubAction } from "./actions";

function useHubErrors() {
  const { t } = useI18n();
  return (code: string | undefined) => (code ? (t.hubs.errors[code as keyof typeof t.hubs.errors] ?? t.auth.errors.generic) : undefined);
}

/** The name and the city of a hub: the same two fields to create one and to change it. */
function HubFields({ values, fe }: { values?: Record<string, string>; fe: (key: string) => string | undefined }) {
  const { t } = useI18n();
  return (
    <>
      <Field label={t.hubs.name} htmlFor="hub-name" error={fe("name")} required>
        <Input id="hub-name" name="name" maxLength={80} defaultValue={values?.name} invalid={!!fe("name")} />
      </Field>
      <Field label={t.hubs.city} htmlFor="hub-city" error={fe("city")}>
        <Input id="hub-city" name="city" maxLength={80} defaultValue={values?.city} />
      </Field>
    </>
  );
}

function useFormErrors(state: { ok: boolean; error?: string; fieldErrors?: Record<string, string[]>; values?: Record<string, string> } | null) {
  const { t } = useI18n();
  const failed = state && !state.ok ? state : null;
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.hubs.errors[code as keyof typeof t.hubs.errors] ?? code) : undefined;
  };
  return { failed, fe };
}

export function CreateHubForm() {
  const { t, locale } = useI18n();
  const err = useHubErrors();
  const [state, action] = useActionState(createHubAction.bind(null, locale), null);
  const { failed, fe } = useFormErrors(state);
  return (
    <form action={action} className="space-y-4" noValidate key={state?.ok ? "done" : "form"}>
      {state?.ok && <Alert tone="ok">{t.hubs.created}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{err(failed.error)}</Alert>}
      <HubFields values={failed?.values} fe={fe} />
      <SubmitButton pendingLabel={t.common.saving}>
        <Plus className="size-4" aria-hidden="true" />
        {t.hubs.create}
      </SubmitButton>
    </form>
  );
}

function EditHubForm({ id, name, city, close }: { id: string; name: string; city: string; close: () => void }) {
  const { t, locale } = useI18n();
  const err = useHubErrors();
  const [state, action] = useActionState(
    async (prev: Parameters<typeof updateHubAction>[2], fd: FormData) => {
      const res = await updateHubAction(id, locale, prev, fd);
      if (res?.ok) close();
      return res;
    },
    null,
  );
  const { failed, fe } = useFormErrors(state);
  return (
    <form action={action} className="space-y-4" noValidate>
      {failed && failed.error !== "invalid" && <Alert tone="bad">{err(failed.error)}</Alert>}
      <HubFields values={failed?.values ?? { name, city }} fe={fe} />
      <SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton>
    </form>
  );
}

export function EditHubButton({ id, name, city }: { id: string; name: string; city: string }) {
  const { t } = useI18n();
  return (
    <ModalButton label={t.hubs.edit} title={t.hubs.edit} closeLabel={t.common.close} variant="ghost" icon={<Pencil className="size-4" aria-hidden="true" />}>
      {(close) => <EditHubForm id={id} name={name} city={city} close={close} />}
    </ModalButton>
  );
}

export function ArchiveHubButton({ id, archived }: { id: string; archived: boolean }) {
  const { t, locale } = useI18n();
  const err = useHubErrors();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await archiveHubAction(id, !archived, locale);
            setError(res.ok ? null : (err(res.error) ?? null));
          })
        }
      >
        {archived ? <ArchiveRestore className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}
        {archived ? t.hubs.restore : t.hubs.archive}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-[var(--st-bad-fg)]">
          {error}
        </span>
      )}
    </>
  );
}

/** A mentor or a group: pick one that sits in no hub and put it in this one. */
export function AddToHub({ hubId, kind, options }: { hubId: string; kind: "mentor" | "course"; options: Array<{ id: string; label: string }> }) {
  const { t, locale } = useI18n();
  const err = useHubErrors();
  const [pick, setPick] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!options.length) return null;
  const label = kind === "mentor" ? t.hubs.addMentor : t.hubs.addGroup;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Select aria-label={label} value={pick} onChange={(e) => setPick(e.target.value)} className="min-w-0 flex-1">
        <option value="">{label}…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
      <Button
        variant="soft"
        size="sm"
        disabled={!pick || pending}
        onClick={() =>
          start(async () => {
            const res = kind === "mentor" ? await assignMentorAction(pick, hubId, locale) : await assignCourseAction(pick, hubId, locale);
            setError(res.ok ? null : (err(res.error) ?? null));
            if (res.ok) setPick("");
          })
        }
      >
        <Plus className="size-4" aria-hidden="true" />
        {t.hubs.add}
      </Button>
      {error && (
        <span role="alert" className="basis-full text-xs text-[var(--st-bad-fg)]">
          {error}
        </span>
      )}
    </div>
  );
}

export function RemoveFromHub({ kind, id, name }: { kind: "mentor" | "course"; id: string; name: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`${t.hubs.remove}: ${name}`}
      title={t.hubs.remove}
      onClick={() => start(async () => void (kind === "mentor" ? await assignMentorAction(id, null, locale) : await assignCourseAction(id, null, locale)))}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-raised hover:text-ink disabled:opacity-50"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}
