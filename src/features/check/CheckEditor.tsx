"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Form";
import { toQuestions } from "@/lib/exam/engine";
import { parseImport } from "@/lib/exam/import";
import { fmt } from "@/lib/i18n";
import { saveCheckAction } from "./actions";

/**
 * The teacher's side of a check: type or paste the questions in the format the platform already reads.
 * Only the questions are asked for; time, shuffling and "answers shown after" are preset on the server.
 */
export function CheckEditor({ sessionId, initial }: { sessionId: string; initial: string }) {
  const { t, locale } = useI18n();
  const c = t.check;
  const router = useRouter();
  const [source, setSource] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const questions = useMemo(() => toQuestions(parseImport(source)), [source]);
  const hasOpen = questions.some((q) => q.kind !== "choice");

  const save = () =>
    start(async () => {
      setError(null);
      const res = await saveCheckAction(locale, sessionId, source);
      if (res.ok) return router.refresh();
      setError(c.errors[res.error as keyof typeof c.errors] ?? t.tests.errors[res.error as keyof typeof t.tests.errors] ?? c.errors.generic);
    });

  return (
    <div className="space-y-3">
      <Field label={c.sourceLabel} htmlFor="check-source" hint={c.sourceHelp}>
        <Textarea id="check-source" rows={9} spellCheck={false} value={source} placeholder={c.sourceExample} onChange={(e) => setSource(e.target.value)} className="font-mono text-[13px]" />
      </Field>
      <p className="text-xs font-medium text-ink-2" aria-live="polite">
        {questions.length ? fmt(c.found, { n: questions.length }) : c.foundNone}
      </p>
      {hasOpen && <Alert tone="bad">{t.tests.errors.choiceOnly}</Alert>}
      {error && <Alert tone="bad">{error}</Alert>}
      <Button type="button" disabled={pending || !questions.length || hasOpen} onClick={save}>
        {pending ? c.saving : c.save}
      </Button>
    </div>
  );
}
