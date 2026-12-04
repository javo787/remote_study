"use client";

import { CircleCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { markSubmittedAction } from "./actions";

export function MarkSubmittedButton({ assignmentId }: { assignmentId: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  if (done) {
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--st-ok-fg)]">
        <CircleCheck className="size-4" aria-hidden="true" />
        {t.calendar.submitted}
      </span>
    );
  }
  return (
    <>
      <Button
        size="sm"
        variant="soft"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await markSubmittedAction(assignmentId, locale);
            if (res.ok) setDone(true);
            else setFailed(true);
          })
        }
      >
        {t.calendar.markSubmitted}
      </Button>
      {failed && (
        <span role="alert" className="ms-2 text-xs text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </span>
      )}
    </>
  );
}
