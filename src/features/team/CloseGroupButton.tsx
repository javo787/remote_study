"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { closeGroupAction } from "./actions";
import { useTeamError } from "./useTeamError";

/** Closes a resale group after one more tap: its join code stops working at once. */
export function CloseGroupButton({ courseId }: { courseId: string }) {
  const { t, locale } = useI18n();
  const r = t.senior.resale.list;
  const text = useTeamError();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!asking) return <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>{r.close}</Button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">{r.closeConfirm}</span>
      <Button
        size="sm"
        variant="danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await closeGroupAction(locale, courseId);
            if (res.ok) setAsking(false);
            else setError(text(res.error));
          })
        }
      >
        {r.close}
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>{t.common.cancel}</Button>
      {error && <span role="alert" className="text-xs text-[var(--st-bad-fg)]">{error}</span>}
    </span>
  );
}
