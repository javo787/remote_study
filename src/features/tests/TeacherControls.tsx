"use client";

import { Check, Copy } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import type { OpenPoints } from "@/lib/exam/engine";
import { LIMITS } from "@/lib/exam/limits";
import type { ActionResult } from "@/types";
import { deleteTestAction, gradeAnswerAction, renewJoinCodeAction, resetAttemptAction, setTestStatusAction } from "./actions";
import { useErrorText } from "./useErrorText";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const errorText = useErrorText();
  const go = (work: () => Promise<ActionResult<unknown>>) =>
    start(async () => {
      setError(null);
      const res = await work();
      // A redirecting action returns nothing.
      if (res && !res.ok) setError(errorText(res.error));
    });
  return { pending, error, go };
}

/** A destructive button that asks once more before it acts. */
function Confirm({ label, confirmLabel, disabled, run }: { label: string; confirmLabel: string; disabled?: boolean; run: () => void }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Button size="sm" variant="danger" disabled={disabled} onClick={() => { setAsking(false); run(); }}>{confirmLabel}</Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>{t.common.cancel}</Button>
    </span>
  );
}

export function TestActions({ testId, status }: { testId: string; status: "draft" | "published" | "closed" }) {
  const { t, locale } = useI18n();
  const r = t.tests.results;
  const { pending, error, go } = useAction();
  return (
    <>
      {status === "published" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => go(() => setTestStatusAction(locale, testId, "closed"))}>{r.close}</Button>
      ) : (
        <Button size="sm" disabled={pending} onClick={() => go(() => setTestStatusAction(locale, testId, "published"))}>{status === "draft" ? r.publish : r.reopen}</Button>
      )}
      <Confirm label={r.delete} confirmLabel={r.deleteConfirm} disabled={pending} run={() => go(() => deleteTestAction(locale, testId))} />
      {error && <span role="alert" className="text-xs text-[var(--st-bad-fg)]">{error}</span>}
    </>
  );
}

export function RetakeButton({ testId, attemptId }: { testId: string; attemptId: string }) {
  const { t, locale } = useI18n();
  const { pending, error, go } = useAction();
  return (
    <>
      <Confirm label={t.tests.results.retake} confirmLabel={t.tests.results.retakeConfirm} disabled={pending} run={() => go(() => resetAttemptAction(locale, testId, attemptId))} />
      {error && <span role="alert" className="text-xs text-[var(--st-bad-fg)]">{error}</span>}
    </>
  );
}

export function GradeForm({ testId, attemptId, questionId, points, comment }: { testId: string; attemptId: string; questionId: string; points?: OpenPoints; comment?: string }) {
  const { t, locale } = useI18n();
  const r = t.tests.results;
  const { pending, error, go } = useAction();
  const [text, setText] = useState(comment ?? "");
  const marks: Array<[OpenPoints, string]> = [[1, r.full], [0.5, r.half], [0, r.zero]];
  return (
    <div className="mt-3 space-y-2">
      <Input aria-label={r.comment} placeholder={r.comment} maxLength={LIMITS.comment} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {marks.map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant={points === value ? "solid" : "outline"}
            aria-pressed={points === value}
            disabled={pending}
            onClick={() => go(() => gradeAnswerAction(locale, testId, attemptId, questionId, value, text))}
          >
            {label}
          </Button>
        ))}
      </div>
      {error && <Alert tone="bad">{error}</Alert>}
    </div>
  );
}

export function JoinCodeCard({ courseId, code }: { courseId: string; code: string | null }) {
  const { t, locale } = useI18n();
  const j = t.tests.join;
  const { pending, error, go } = useAction();
  const [copied, setCopied] = useState(false);
  return (
    <RimCard className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="text-sm font-semibold text-ink">{j.title}</h2>
        <p className="mt-1 max-w-md text-[13px] text-muted">{j.hint}</p>
        {error && <p role="alert" className="mt-1 text-xs text-[var(--st-bad-fg)]">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {code && <code className="select-all rounded-xl bg-raised px-4 py-2 text-xl font-bold tracking-[0.2em] text-ink">{code}</code>}
        {code && (
          <Button
            size="icon"
            variant="outline"
            aria-label={j.title}
            onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          </Button>
        )}
        <Button size="sm" variant={code ? "ghost" : "solid"} disabled={pending} onClick={() => { setCopied(false); go(() => renewJoinCodeAction(locale, courseId)); }}>
          {code ? j.renew : j.create}
        </Button>
      </div>
    </RimCard>
  );
}
