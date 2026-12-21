"use client";

import { Play, RotateCcw, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { fmt } from "@/lib/i18n";
import type { TestStatus } from "@/server/db/schema";
import { setCheckStatusAction } from "./actions";

/** Opens the check for the room and closes it again: one big button, because it is pressed in a classroom, on a phone. */
export function CheckControls({ sessionId, status, blocked, openMin }: { sessionId: string; status: TestStatus; blocked: boolean; openMin: number }) {
  const { t, locale } = useI18n();
  const c = t.check;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const go = (next: "published" | "closed") =>
    start(async () => {
      setError(null);
      const res = await setCheckStatusAction(locale, sessionId, next);
      if (res.ok) return router.refresh();
      const known = c.errors[res.error as keyof typeof c.errors];
      setError(known ? fmt(known, { n: openMin }) : c.errors.generic);
    });

  return (
    <div className="space-y-2">
      {error && <Alert tone="bad">{error}</Alert>}
      {status === "published" ? (
        <Button type="button" variant="outline" size="lg" disabled={blocked || pending} onClick={() => go("closed")}>
          <Square className="size-4" aria-hidden="true" />
          {c.close}
        </Button>
      ) : (
        <Button type="button" size="lg" disabled={blocked || pending} onClick={() => go("published")}>
          {status === "closed" ? <RotateCcw className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          {status === "closed" ? c.reopen : c.open}
        </Button>
      )}
      {status === "draft" && <p className="text-xs text-muted">{c.openHint}</p>}
    </div>
  );
}
