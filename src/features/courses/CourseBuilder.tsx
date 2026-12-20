"use client";

import { Plus, Trash2 } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { UploadButton } from "@/features/media/UploadButton";
import { createCourseAction } from "./actions";
import { COURSE_FORMATS, COURSE_LEVELS, LESSON_KINDS } from "./schema";

interface LessonDraft {
  key: number;
  title: string;
  durationMin: string;
  kind: (typeof LESSON_KINDS)[number];
  video: string;
}
interface ModuleDraft {
  key: number;
  title: string;
  lessons: LessonDraft[];
}

/** Basics + curriculum editor + pricing. One form, two intents (draft / submit), curriculum travels as JSON. */
export function CourseBuilder({ categories, showPricing }: { categories: Array<{ id: string; name: string }>; showPricing: boolean }) {
  const { t, locale } = useI18n();
  const n = t.teacher.new;
  const [state, action] = useActionState(createCourseAction.bind(null, locale, true), null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? {};

  const seq = useRef(1);
  const nextKey = () => seq.current++;
  const blankLesson = (): LessonDraft => ({ key: nextKey(), title: "", durationMin: "10", kind: "video", video: "" });
  const [modules, setModules] = useState<ModuleDraft[]>(() => [{ key: 0, title: "", lessons: [{ key: nextKey(), title: "", durationMin: "10", kind: "video", video: "" }] }]);

  const patchModule = (mi: number, patch: Partial<ModuleDraft>) => setModules((ms) => ms.map((m, i) => (i === mi ? { ...m, ...patch } : m)));
  const patchLesson = (mi: number, li: number, patch: Partial<LessonDraft>) =>
    setModules((ms) => ms.map((m, i) => (i === mi ? { ...m, lessons: m.lessons.map((l, j) => (j === li ? { ...l, ...patch } : l)) } : m)));

  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  const curriculum = JSON.stringify(modules.map((m) => ({ title: m.title, lessons: m.lessons.map((l) => ({ title: l.title, durationMin: Number(l.durationMin), kind: l.kind, video: l.kind === "video" ? l.video : "" })) })));
  const curriculumError = fe("curriculum");

  return (
    <form action={action} noValidate className="space-y-6">
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}
      {failed?.error === "invalid" && <Alert tone="bad">{t.auth.errors.invalid}</Alert>}
      <input type="hidden" name="curriculum" value={curriculum} />

      <RimCard pad="lg">
        <SectionTitle title={n.basics} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={n.fields.title} htmlFor="title" error={fe("title")} required className="sm:col-span-2">
            <Input id="title" name="title" placeholder={n.fields.titlePlaceholder} defaultValue={v.title} invalid={!!fe("title")} />
          </Field>
          <Field label={n.fields.summary} htmlFor="summary" error={fe("summary")} required className="sm:col-span-2">
            <Textarea id="summary" name="summary" rows={4} placeholder={n.fields.summaryPlaceholder} defaultValue={v.summary} invalid={!!fe("summary")} />
          </Field>
          <Field label={n.fields.category} htmlFor="categoryId" error={fe("categoryId")} required>
            <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? categories[0]?.id} invalid={!!fe("categoryId")}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-5">
            <Field label={n.fields.format} htmlFor="format">
              <Select id="format" name="format" defaultValue={v.format ?? "recorded"}>
                {COURSE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {t.format[f]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={n.fields.level} htmlFor="level">
              <Select id="level" name="level" defaultValue={v.level ?? "beginner"}>
                {COURSE_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {t.common.levels[l]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      </RimCard>

      <RimCard pad="lg">
        <SectionTitle title={n.curriculum} />
        {curriculumError && <Alert tone="bad" className="mb-4">{curriculumError}</Alert>}
        <div className="space-y-5">
          {modules.map((m, mi) => (
            <fieldset key={m.key} className="rounded-2xl bg-raised/50 p-4 ring-1 ring-line/70">
              <legend className="sr-only">
                {n.moduleTitle} {mi + 1}
              </legend>
              <div className="flex items-end gap-3">
                <Field label={`${n.moduleTitle} ${mi + 1}`} htmlFor={`m-${m.key}`} error={fe(`curriculum.${mi}.title`)} className="flex-1">
                  <Input id={`m-${m.key}`} value={m.title} onChange={(e) => patchModule(mi, { title: e.target.value })} invalid={!!fe(`curriculum.${mi}.title`)} />
                </Field>
                <Button variant="ghost" size="icon" aria-label={n.removeModule} disabled={modules.length === 1} onClick={() => setModules((ms) => ms.filter((_, i) => i !== mi))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>

              <ul className="mt-4 space-y-3">
                {m.lessons.map((l, li) => (
                  <li key={l.key} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_8rem_auto] sm:items-end">
                    <Field label={n.lessonTitle} htmlFor={`l-${l.key}`} error={fe(`curriculum.${mi}.lessons.${li}.title`)}>
                      <Input id={`l-${l.key}`} value={l.title} onChange={(e) => patchLesson(mi, li, { title: e.target.value })} invalid={!!fe(`curriculum.${mi}.lessons.${li}.title`)} />
                    </Field>
                    <Field label={n.minutes} htmlFor={`d-${l.key}`} error={fe(`curriculum.${mi}.lessons.${li}.durationMin`)}>
                      <Input id={`d-${l.key}`} type="number" min={1} max={600} value={l.durationMin} onChange={(e) => patchLesson(mi, li, { durationMin: e.target.value })} invalid={!!fe(`curriculum.${mi}.lessons.${li}.durationMin`)} />
                    </Field>
                    <Field label={n.kind} htmlFor={`k-${l.key}`}>
                      <Select id={`k-${l.key}`} value={l.kind} onChange={(e) => patchLesson(mi, li, { kind: e.target.value as LessonDraft["kind"] })}>
                        {LESSON_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {t.student.course.kinds[k]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Button variant="ghost" size="icon" aria-label={n.removeLesson} disabled={m.lessons.length === 1} onClick={() => patchModule(mi, { lessons: m.lessons.filter((_, j) => j !== li) })}>
                      <Trash2 className="size-4" />
                    </Button>
                    {l.kind === "video" && (
                      <div className="sm:col-span-full">
                        <Field label={n.videoUrl} htmlFor={`v-${l.key}`} error={fe(`curriculum.${mi}.lessons.${li}.video`)}>
                          <Input id={`v-${l.key}`} type="url" inputMode="url" placeholder="https://youtu.be/…" value={l.video} onChange={(e) => patchLesson(mi, li, { video: e.target.value })} invalid={!!fe(`curriculum.${mi}.lessons.${li}.video`)} />
                        </Field>
                        <div className="mt-2">
                          <UploadButton kind="video" courseId={String(l.key)} onDone={(url) => patchLesson(mi, li, { video: url })} />
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <Button variant="soft" size="sm" className="mt-4" onClick={() => patchModule(mi, { lessons: [...m.lessons, blankLesson()] })}>
                <Plus className="size-4" aria-hidden="true" />
                {n.addLesson}
              </Button>
            </fieldset>
          ))}
        </div>
        <Button variant="outline" className="mt-5" onClick={() => setModules((ms) => [...ms, { key: nextKey(), title: "", lessons: [blankLesson()] }])}>
          <Plus className="size-4" aria-hidden="true" />
          {n.addModule}
        </Button>
      </RimCard>

      <RimCard pad="lg">
        {showPricing && (
          <>
            <SectionTitle title={n.pricing} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={n.fields.price} htmlFor="price" error={fe("price")}>
                <Input id="price" name="price" type="number" min={0} step="0.01" defaultValue={v.price ?? "0"} invalid={!!fe("price")} />
              </Field>
              <Field label={n.fields.compareAt} htmlFor="compareAtPrice" error={fe("compareAtPrice")}>
                <Input id="compareAtPrice" name="compareAtPrice" type="number" min={0} step="0.01" defaultValue={v.compareAtPrice ?? ""} invalid={!!fe("compareAtPrice")} />
              </Field>
            </div>
          </>
        )}
        <p className={showPricing ? "mt-4 text-sm text-muted" : "text-sm text-muted"}>{n.reviewNote}</p>
      </RimCard>

      <div className="flex flex-wrap justify-end gap-3">
        <SubmitButton name="intent" value="draft" variant="outline" size="lg" pendingLabel={t.common.saving}>
          {n.saveDraft}
        </SubmitButton>
        <SubmitButton name="intent" value="submit" size="lg" pendingLabel={t.common.saving}>
          {n.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
