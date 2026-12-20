"use client";

import { useI18n } from "@/components/layout/Providers";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { MATERIAL_KINDS, MATERIAL_LIMITS, type MaterialKind } from "@/lib/library";
import type { LibraryCourse } from "@/server/dal/library.dal";
import { useLibraryError } from "./useLibraryError";

export interface FieldValues {
  title: string;
  author: string;
  description: string;
  kind: MaterialKind;
  courseIds: string[];
  published: boolean;
}

/** The details of a material: the same fields when it is uploaded and when it is edited. */
export function MaterialFields({
  values,
  onChange,
  courses,
  errors,
  idPrefix,
  disabled,
}: {
  values: FieldValues;
  onChange: (patch: Partial<FieldValues>) => void;
  courses: LibraryCourse[];
  errors: Record<string, string[]>;
  idPrefix: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const f = t.library.form;
  const errorText = useLibraryError();
  const error = (field: string) => (errors[field]?.[0] ? errorText(errors[field][0]) : undefined);
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <fieldset disabled={disabled} className="space-y-4">
      <Field label={f.title} htmlFor={id("title")} error={error("title")} required>
        <Input id={id("title")} value={values.title} maxLength={MATERIAL_LIMITS.title} invalid={!!errors.title} onChange={(e) => onChange({ title: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={f.author} htmlFor={id("author")} error={error("author")}>
          <Input id={id("author")} value={values.author} maxLength={MATERIAL_LIMITS.author} onChange={(e) => onChange({ author: e.target.value })} />
        </Field>
        <Field label={f.kind} htmlFor={id("kind")}>
          <Select id={id("kind")} value={values.kind} onChange={(e) => onChange({ kind: e.target.value as MaterialKind })}>
            {MATERIAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.library.kinds[k]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="space-y-1.5">
        <p id={id("courses")} className="text-sm font-medium text-ink">
          {f.courses}
          <span className="ms-0.5 text-[var(--bad)]" aria-hidden="true">*</span>
        </p>
        <div role="group" aria-labelledby={id("courses")} className="max-h-48 overflow-y-auto rounded-xl bg-field p-1.5 ring-1 ring-inset ring-line">
          {courses.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-raised">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                checked={values.courseIds.includes(c.id)}
                onChange={(e) => onChange({ courseIds: e.target.checked ? [...values.courseIds, c.id] : values.courseIds.filter((x) => x !== c.id) })}
              />
              <span className="min-w-0 break-words">{c.title}</span>
            </label>
          ))}
        </div>
        {error("courseIds") ? <p className="text-xs font-medium text-[var(--bad)]">{error("courseIds")}</p> : <p className="text-xs text-muted">{f.coursesHint}</p>}
      </div>
      <Field label={f.description} htmlFor={id("description")} error={error("description")}>
        <Textarea id={id("description")} value={values.description} maxLength={MATERIAL_LIMITS.description} className="min-h-20" onChange={(e) => onChange({ description: e.target.value })} />
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
        <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={values.published} onChange={(e) => onChange({ published: e.target.checked })} />
        {f.publish}
      </label>
    </fieldset>
  );
}
