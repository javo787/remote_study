"use client";

import { Check, LoaderCircle, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import type { PracticeQuestion } from "@/lib/exam/practice";
import { fmt, withLocale } from "@/lib/i18n";
import { createPracticeTestAction, suggestPracticeAction } from "./actions";
import { useErrorText } from "./useErrorText";

interface Draft {
  topic: string;
  items: PracticeQuestion[];
  picked: boolean[];
}

/**
 * Weak topics of a finished test → a practice test. The teacher asks for a draft of new questions on a topic, reads
 * them (the right answer and the explanation are shown), unticks what is wrong and saves the rest as a draft test.
 * The AI never publishes anything: the saved test is opened for students by the teacher, like any other.
 */
export function PracticePanel({ testId, topics, bar, count }: { testId: string; topics: Array<{ topic: string; percent: number }>; bar: number; count: number }) {
  const { t, locale } = useI18n();
  const p = t.tests.practice;
  const router = useRouter();
  const errorText = useErrorText();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const ask = (topic: string) => {
    setError(null);
    setWorking(topic);
    start(async () => {
      const res = await suggestPracticeAction(testId, topic);
      if (!res.ok) {
        setError(errorText(res.error));
        setDraft(null);
        return;
      }
      const items = res.data ?? [];
      setDraft({ topic, items, picked: items.map(() => true) });
    });
  };

  const save = () => {
    if (!draft) return;
    const chosen = draft.items.filter((_, i) => draft.picked[i]);
    setError(null);
    start(async () => {
      const res = await createPracticeTestAction(locale, testId, draft.topic, chosen);
      if (!res.ok) {
        setError(errorText(res.error));
        return;
      }
      router.push(withLocale(locale, `/teacher/tests/${res.data}/edit`));
    });
  };

  const chosenCount = draft ? draft.picked.filter(Boolean).length : 0;

  return (
    <RimCard className="mb-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Sparkles className="size-4 text-[var(--primary)]" aria-hidden="true" />
        {p.title}
      </h2>
      <p className="mt-1 text-[13px] text-muted">{fmt(p.hint, { n: bar, count })}</p>

      <ul className="mt-4 space-y-4">
        {topics.map(({ topic, percent }) => {
          const open = draft?.topic === topic;
          const busy = pending && working === topic;
          return (
            <li key={topic}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="min-w-0 break-words font-medium text-ink">{topic}</span>
                  <Badge tone={percent < 50 ? "bad" : "warn"}>{percent}%</Badge>
                </span>
                <Button size="sm" variant="soft" disabled={pending} onClick={() => ask(topic)}>
                  {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                  {busy ? p.generating : open ? p.regenerate : p.generate}
                </Button>
              </div>

              {open && draft && (
                <div className="mt-3 space-y-3">
                  <Alert tone="info">{p.caution}</Alert>
                  <ol className="space-y-2.5">
                    {draft.items.map((q, i) => (
                      <li key={i} className="rounded-xl bg-raised p-3">
                        <label className="flex cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={draft.picked[i]}
                            onChange={(e) => setDraft({ ...draft, picked: draft.picked.map((v, k) => (k === i ? e.target.checked : v)) })}
                            className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-medium text-ink">{q.text}</span>
                            <span className="mt-2 block space-y-1">
                              {q.options.map((o, k) => (
                                <span key={k} className={cn("flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-sm", k === q.correct ? "bg-[var(--st-ok-bg)] font-medium text-[var(--st-ok-fg)]" : "text-ink-2")}>
                                  {k === q.correct ? <Check className="mt-0.5 size-4 shrink-0" aria-label={t.tests.results.rightOption} /> : <span className="size-4 shrink-0" aria-hidden="true" />}
                                  <span className="min-w-0 break-words">{o}</span>
                                </span>
                              ))}
                            </span>
                            <span className="mt-2 block break-words text-[13px] text-muted">
                              <span className="font-semibold">{t.tests.results.explanation}: </span>
                              {q.explanation}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ol>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-muted">{fmt(p.selected, { n: chosenCount })}</span>
                    <Button size="sm" disabled={pending || chosenCount === 0} onClick={save}>
                      {pending && working === topic && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                      {p.create}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {error && <Alert tone="bad" className="mt-4">{error}</Alert>}
    </RimCard>
  );
}
