"use client";

import { UserMinus } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { removeMemberAction } from "./actions";
import { useTeamError } from "./useTeamError";

/** Takes a person off the team; asks once more first, because it ends the senior teacher's view of their courses. */
export function RemoveMemberButton({ memberId, name }: { memberId: string; name: string }) {
  const { t, locale } = useI18n();
  const text = useTeamError();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!asking) {
    return (
      <Button size="sm" variant="ghost" aria-label={`${t.senior.team.remove}: ${name}`} onClick={() => setAsking(true)}>
        <UserMinus className="size-3.5" aria-hidden="true" />
        {t.senior.team.remove}
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
      <Button
        size="sm"
        variant="danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await removeMemberAction(locale, memberId);
            if (res.ok) setAsking(false);
            else setError(text(res.error));
          })
        }
      >
        {t.senior.team.remove}
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
        {t.common.cancel}
      </Button>
      {error && <span role="alert" className="w-full text-end text-xs text-[var(--st-bad-fg)]">{error}</span>}
    </span>
  );
}
