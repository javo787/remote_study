"use client";

import { Bell } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { fmt } from "@/lib/i18n";
import { remindAction } from "../actions";
import { useErrorText } from "../useErrorText";

/** A nudge for everybody who still has cards waiting today. Each student is reminded at most once a day. */
export function RemindButton({ courseId }: { courseId: string }) {
  const { t } = useI18n();
  const p = t.cards.progress;
  const errorText = useErrorText();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setNote(null);
            const res = await remindAction(courseId);
            if (!res.ok) return setNote({ tone: "bad", text: errorText(res.error) });
            const { sent = 0, skipped = 0 } = res.data ?? {};
            setNote({ tone: "ok", text: sent + skipped === 0 ? p.nobodyToRemind : fmt(p.reminded, { sent, skipped }) });
          })
        }
      >
        <Bell className="size-3.5" aria-hidden="true" />
        {p.remind}
      </Button>
      {note && (
        <span role={note.tone === "bad" ? "alert" : "status"} className={note.tone === "bad" ? "text-xs font-medium text-[var(--st-bad-fg)]" : "text-xs font-medium text-[var(--st-ok-fg)]"}>
          {note.text}
        </span>
      )}
    </>
  );
}
