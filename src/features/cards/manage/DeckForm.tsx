"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { withLocale } from "@/lib/i18n";
import { DECK_LIMITS, type AnswerMode } from "@/lib/srs/types";
import { saveDeckAction } from "../actions";
import type { Area } from "../schema";
import { useErrorText } from "../useErrorText";

export interface DeckFormValues {
  courseId: string;
  title: string;
  description: string;
  answerMode: AnswerMode;
  newPerDay: string;
  reviewsPerDay: string;
}

/** One form for a new deck and for the settings of an existing one. */
export function DeckForm({
  area,
  deckId,
  initial,
  courses,
  locked = false,
}: {
  area: Area;
  deckId: string | null;
  initial: DeckFormValues;
  courses: Array<{ id: string; title: string }>;
  /** Students have started the deck: it stays on its course. */
  locked?: boolean;
}) {
  const { t, locale } = useI18n();
  const s = t.cards.settings;
  const router = useRouter();
  const errorText = useErrorText();
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const set = <K extends keyof DeckFormValues>(key: K, value: DeckFormValues[K]) => {
    setSaved(false);
    setV((old) => ({ ...old, [key]: value }));
  };
  const fieldError = (key: string) => {
    const code = invalid[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? t.auth.errors.numberInvalid) : undefined;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInvalid({});
    start(async () => {
      const res = await saveDeckAction(locale, area, deckId, v);
      if (res.ok) {
        if (!deckId) return router.push(withLocale(locale, `/${area}/cards/${res.data}/cards`));
        return setSaved(true);
      }
      setInvalid(res.fieldErrors ?? {});
      setError(res.error === "invalid" ? null : errorText(res.error));
    });
  };

  const number = (key: "newPerDay" | "reviewsPerDay", label: string, hint: string, limits: { min: number; max: number }) => (
    <Field label={label} htmlFor={`deck-${key}`} hint={hint} error={fieldError(key)}>
      <Input
        id={`deck-${key}`}
        type="number"
        inputMode="numeric"
        min={limits.min}
        max={limits.max}
        value={v[key]}
        invalid={!!fieldError(key)}
        onChange={(ev) => set(key, ev.target.value)}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        <RimCard className="space-y-5">
          {locked && <Alert tone="info">{s.courseLocked}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={s.name} htmlFor="deck-title" error={fieldError("title")} required>
              <Input id="deck-title" value={v.title} maxLength={DECK_LIMITS.title} invalid={!!fieldError("title")} onChange={(ev) => set("title", ev.target.value)} />
            </Field>
            <Field label={s.course} htmlFor="deck-course" error={fieldError("courseId")} required>
              <Select id="deck-course" value={v.courseId} disabled={locked} onChange={(ev) => set("courseId", ev.target.value)}>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label={s.description} htmlFor="deck-description" error={fieldError("description")}>
            <Textarea id="deck-description" rows={2} className="min-h-20" value={v.description} maxLength={DECK_LIMITS.description} onChange={(ev) => set("description", ev.target.value)} />
          </Field>

          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-ink">{s.mode}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["flip", "type"] as const).map((mode) => (
                <label
                  key={mode}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-xl p-3.5 ring-1 ring-inset transition focus-within:ring-2 focus-within:ring-brand",
                    v.answerMode === mode ? "bg-brand-dim ring-2 ring-brand" : "bg-field ring-line hover:bg-raised",
                  )}
                >
                  <input type="radio" name="answerMode" value={mode} checked={v.answerMode === mode} onChange={() => set("answerMode", mode)} className="mt-1 size-4 shrink-0 accent-[var(--primary)]" />
                  <span>
                    <span className="block text-sm font-semibold text-ink">{t.cards.modes[mode]}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{mode === "flip" ? s.modeFlip : s.modeType}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            {number("newPerDay", s.newPerDay, s.newPerDayHint, DECK_LIMITS.newPerDay)}
            {number("reviewsPerDay", s.reviewsPerDay, s.reviewsPerDayHint, DECK_LIMITS.reviewsPerDay)}
          </div>
        </RimCard>

        {error && <Alert tone="bad">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending || !v.title.trim()}>
            {deckId ? s.save : s.create}
          </Button>
          {saved && (
            <span role="status" className="text-sm font-medium text-[var(--st-ok-fg)]">
              {s.saved}
            </span>
          )}
        </div>
      </div>

      <RimCard className="text-sm">
        <h2 className="text-base font-semibold text-ink">{s.howTitle}</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">{s.how}</p>
      </RimCard>
    </form>
  );
}
