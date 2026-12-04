"use client";

import { CircleCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { markPayoutPaidAction } from "./actions";

export function MarkPaidButton({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="soft"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await markPayoutPaidAction(id, locale);
            setError(!res.ok);
          })
        }
      >
        <CircleCheck className="size-3.5" aria-hidden="true" />
        {t.admin.finance.payouts.markPaid}
      </Button>
      {error && (
        <span role="alert" className="ms-2 text-xs text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </span>
      )}
    </>
  );
}
