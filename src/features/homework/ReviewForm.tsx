"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { reviewWorkAction } from "./actions";

/** Grade the work, or send it back with a comment that says what to redo. */
export function ReviewForm({ assignmentId, studentId, maxScore, score, feedback }: { assignmentId: string; studentId: string; maxScore: number; score?: number; feedback?: string }) {
  const { t, locale } = useI18n();
  const r = t.homework.review;
  const [state, action] = useActionState(reviewWorkAction.bind(null, assignmentId, studentId, locale), null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? { score: score === undefined ? "" : String(score), feedback: feedback ?? "" };
  const id = `rv-${studentId}`;
  return (
    <form action={action} className="space-y-3" noValidate>
      {state?.ok && <Alert tone="ok">{r.saved}</Alert>}
      {failed && <Alert tone="bad">{t.homework.errors[failed.error as keyof typeof t.homework.errors] ?? t.auth.errors.generic}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field label={t.homework.review.score.replace("{max}", String(maxScore))} htmlFor={`${id}-score`}>
          <Input id={`${id}-score`} name="score" type="number" inputMode="numeric" min={0} max={maxScore} step={1} defaultValue={v.score} />
        </Field>
        <Field label={r.comment} htmlFor={`${id}-fb`} hint={r.commentHint}>
          <Textarea id={`${id}-fb`} name="feedback" rows={3} maxLength={1000} defaultValue={v.feedback} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="intent" value="grade" pendingLabel={t.common.saving}>
          {r.save}
        </SubmitButton>
        <SubmitButton name="intent" value="return" variant="outline" pendingLabel={t.common.saving}>
          {r.sendBack}
        </SubmitButton>
      </div>
    </form>
  );
}
