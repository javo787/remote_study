"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { parseImport } from "@/lib/exam/import";
import { LIMITS } from "@/lib/exam/limits";
import { decodeTextFile } from "@/lib/exam/parser";
import { fmt, withLocale } from "@/lib/i18n";
import { saveTestAction } from "./actions";
import { useErrorText } from "./useErrorText";

export interface EditorValues {
  courseId: string;
  title: string;
  timeLimitMin: string;
  passingPercent: string;
  retakes: boolean;
  maxAttempts: string;
  questionsPerAttempt: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showAnswers: string;
  proctored: boolean;
  maxViolations: string;
  source: string;
}

/**
 * One editor for typing and importing: the questions are plain text in the same format Active Study uses, so a
 * teacher can paste or upload a file they already have and see at once what was read and what was left out.
 */
export function TestEditor({ testId, initial, courses, locked = false }: { testId: string | null; initial: EditorValues; courses: Array<{ id: string; title: string }>; locked?: boolean }) {
  const { t, locale } = useI18n();
  const e = t.tests.editor;
  const router = useRouter();
  const errorText = useErrorText();
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const parsed = useMemo(() => parseImport(v.source), [v.source]);
  const preview = useDeferredValue(parsed);

  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => setV((old) => ({ ...old, [key]: value }));
  const fieldError = (key: string) => {
    const code = invalid[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? t.auth.errors.numberInvalid) : undefined;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInvalid({});
    start(async () => {
      const res = await saveTestAction(locale, testId, v);
      if (res.ok) return router.push(withLocale(locale, `/teacher/tests/${res.data}`));
      setInvalid(res.fieldErrors ?? {});
      setError(res.error === "invalid" ? null : errorText(res.error));
    });
  };

  const check = (key: "shuffleQuestions" | "shuffleOptions" | "proctored" | "retakes", label: string) => (
    <label className="flex items-start gap-2.5 text-sm text-ink">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" checked={v[key]} onChange={(ev) => set(key, ev.target.checked)} />
      {label}
    </label>
  );
  const number = (key: "timeLimitMin" | "passingPercent" | "maxAttempts" | "questionsPerAttempt" | "maxViolations", label: string, hint?: string) => (
    <Field label={label} htmlFor={`t-${key}`} hint={hint} error={fieldError(key)}>
      <Input id={`t-${key}`} type="number" inputMode="numeric" min={1} value={v[key]} invalid={!!fieldError(key)} onChange={(ev) => set(key, ev.target.value)} />
    </Field>
  );

  return (
    <form onSubmit={submit} className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]" noValidate>
      <RimCard className="space-y-4">
        {locked && <Alert tone="info">{e.locked}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={e.name} htmlFor="t-title" error={fieldError("title")} required>
            <Input id="t-title" value={v.title} invalid={!!fieldError("title")} onChange={(ev) => set("title", ev.target.value)} />
          </Field>
          <Field label={e.course} htmlFor="t-course" error={fieldError("courseId")} required>
            <Select id="t-course" value={v.courseId} disabled={locked} onChange={(ev) => set("courseId", ev.target.value)}>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label={e.questions} htmlFor="t-source" required>
          <Textarea
            id="t-source"
            className="min-h-96 font-mono text-[13px]"
            value={v.source}
            maxLength={LIMITS.source}
            placeholder={e.example}
            spellCheck={false}
            onChange={(ev) => set("source", ev.target.value)}
          />
        </Field>

        {!locked && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink ring-1 ring-inset ring-line hover:bg-raised focus-within:ring-2 focus-within:ring-brand">
            <Upload className="size-4" aria-hidden="true" />
            {e.upload}
            <input
              type="file"
              accept=".txt,.text,.qst,.md,text/plain"
              className="sr-only"
              onChange={async (ev) => {
                const input = ev.target;
                const file = input.files?.[0];
                if (file && file.size <= LIMITS.source * 4) set("source", decodeTextFile(await file.arrayBuffer()).slice(0, LIMITS.source));
                input.value = "";
              }}
            />
          </label>
        )}

        {v.source.trim() && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-ink" role="status">
              {fmt(e.found, { n: preview.questions.length, choice: preview.counts.choice, open: preview.counts.open })}
              {preview.skipped > 0 && <span className="ms-2 text-[var(--st-bad-fg)]">{fmt(e.skipped, { n: preview.skipped })}</span>}
            </p>
            {preview.issues.length > 0 && (
              <ul className="scroll-thin max-h-40 space-y-1 overflow-y-auto text-xs">
                {preview.issues.slice(0, 100).map((issue, i) => (
                  <li key={i} className={issue.skipped ? "text-[var(--st-bad-fg)]" : "text-muted"}>
                    {fmt(e.line, { n: issue.line })}: {e.issues[issue.kind]} — {issue.excerpt}
                  </li>
                ))}
              </ul>
            )}
            <ol className="scroll-thin max-h-96 space-y-3 overflow-y-auto rounded-xl bg-raised p-4 text-sm">
              {preview.questions.map((q, i) => (
                <li key={i}>
                  <p className="font-medium text-ink">
                    {i + 1}. {q.text}
                    {q.topic && <Badge tone="brand" className="ms-2 align-middle">{q.topic}</Badge>}
                  </p>
                  {q.kind === "choice" ? (
                    <ul className="mt-1 space-y-0.5 ps-5">
                      {q.options.map((option, j) => (
                        <li key={j} className={j === q.correctOption ? "font-semibold text-[var(--st-ok-fg)]" : "text-muted"}>
                          {j === q.correctOption ? "✓" : "·"} {option}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 whitespace-pre-wrap ps-5 text-muted">✎ {q.reference ?? "…"}</p>
                  )}
                  {q.explanation && (
                    <p className="mt-1.5 whitespace-pre-wrap ps-5 text-[13px] text-ink-2">
                      <span className="font-semibold">{e.explanationLabel}:</span> {q.explanation}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </RimCard>

      <div className="space-y-6">
        <RimCard className="space-y-4">
          {number("timeLimitMin", e.minutes)}
          {number("passingPercent", e.passing, e.passingHint)}
          {check("retakes", e.retakes)}
          {v.retakes && <p className="-mt-2 ps-6 text-xs text-muted">{e.retakesHint}</p>}
          {v.retakes && number("maxAttempts", e.maxAttempts, e.maxAttemptsHint)}
          {number("questionsPerAttempt", e.perAttempt, e.perAttemptHint)}
          {check("shuffleQuestions", e.shuffleQuestions)}
          {check("shuffleOptions", e.shuffleOptions)}
          <Field label={e.showAnswers} htmlFor="t-show">
            <Select id="t-show" value={v.showAnswers} onChange={(ev) => set("showAnswers", ev.target.value)}>
              <option value="never">{e.showNever}</option>
              <option value="submit">{e.showSubmit}</option>
              <option value="closed">{e.showClosed}</option>
            </Select>
          </Field>
          {check("proctored", e.proctored)}
          {v.proctored && number("maxViolations", e.maxViolations)}
          {error && <Alert tone="bad">{error}</Alert>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? t.common.saving : e.save}
          </Button>
        </RimCard>

        <RimCard>
          <h2 className="text-sm font-semibold text-ink">{e.formatTitle}</h2>
          <p className="mt-1.5 text-[13px] text-muted">{e.formatBody}</p>
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-raised p-3 text-xs text-ink-2">{e.example}</pre>
        </RimCard>
      </div>
    </form>
  );
}
