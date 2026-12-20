"use client";

import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ModalButton } from "@/components/ui/Modal";
import { fmt } from "@/lib/i18n";
import type { LibraryCourse, ManagedMaterialDto } from "@/server/dal/library.dal";
import type { ActionResult } from "@/types";
import { deleteMaterialAction, setMaterialPublishedAction, updateMaterialAction } from "./actions";
import { MaterialFields, type FieldValues } from "./MaterialFields";
import { useLibraryError } from "./useLibraryError";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const errorText = useLibraryError();
  const go = (work: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      setFieldErrors({});
      try {
        const res = await work();
        if (res.ok) return after?.();
        setFieldErrors(res.fieldErrors ?? {});
        setError(errorText(res.error));
      } catch {
        setError(errorText("generic"));
      }
    });
  return { pending, error, fieldErrors, go };
}

function EditForm({ material, courses, close }: { material: ManagedMaterialDto; courses: LibraryCourse[]; close: () => void }) {
  const { t, locale } = useI18n();
  const { pending, error, fieldErrors, go } = useAction();
  // A course that was archived since is not offered for new uploads, but stays ticked here.
  const options = [...courses, ...material.courses.filter((c) => !courses.some((x) => x.id === c.id))];
  const [values, setValues] = useState<FieldValues>({
    title: material.title,
    author: material.author ?? "",
    description: material.description ?? "",
    kind: material.kind,
    courseIds: material.courses.map((c) => c.id),
    published: material.published,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    go(() => updateMaterialAction(locale, material.id, values), close);
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-start" noValidate>
      <MaterialFields values={values} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} courses={options} errors={fieldErrors} idPrefix={`edit-${material.id}`} disabled={pending} />
      {error && <Alert tone="bad">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
        <Button type="submit" disabled={pending}>{pending ? t.common.saving : t.common.save}</Button>
      </div>
    </form>
  );
}

export function ManageControls({ material, courses }: { material: ManagedMaterialDto; courses: LibraryCourse[] }) {
  const { t, locale } = useI18n();
  const l = t.library;
  const publish = useAction();
  const removal = useAction();
  const Icon = material.published ? EyeOff : Eye;

  return (
    <>
      <Button size="sm" variant="outline" disabled={publish.pending} onClick={() => publish.go(() => setMaterialPublishedAction(locale, material.id, !material.published))}>
        <Icon className="size-3.5" aria-hidden="true" />
        {material.published ? l.hide : l.show}
      </Button>
      <ModalButton label={t.common.edit} title={l.form.editTitle} closeLabel={t.common.close} variant="outline" icon={<Pencil className="size-3.5" aria-hidden="true" />}>
        {(close) => <EditForm material={material} courses={courses} close={close} />}
      </ModalButton>
      <ModalButton label={t.common.delete} title={t.common.delete} closeLabel={t.common.close} icon={<Trash2 className="size-3.5" aria-hidden="true" />}>
        {(close) => (
          <div className="space-y-4 text-start">
            <p className="break-words text-sm text-ink-2">{fmt(l.deleteConfirm, { title: material.title })}</p>
            {removal.error && <Alert tone="bad">{removal.error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
              <Button variant="danger" disabled={removal.pending} onClick={() => removal.go(() => deleteMaterialAction(locale, material.id), close)}>{t.common.delete}</Button>
            </div>
          </div>
        )}
      </ModalButton>
      {publish.error && <p role="alert" className="w-full text-xs font-medium text-[var(--bad)]">{publish.error}</p>}
    </>
  );
}
