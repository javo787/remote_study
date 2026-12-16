"use client";

import { Copy, ExternalLink, Radio } from "lucide-react";
import { useActionState, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { setSessionLinkAction } from "./actions";
import { SessionLinkModal } from "./TeacherControls";

export function NextLessonCard({ id, title, course, when, link }: { id: string; title: string; course: string; when: string; link?: string }) {
  const { t, locale } = useI18n();
  const s = t.teacher.schedule;
  const [copied, setCopied] = useState(false);
  const [state, save, pending] = useActionState(setSessionLinkAction.bind(null, id, locale), null);
  return (
    <RimCard className="grid gap-3">
      <div>
        <p className="text-lg font-semibold text-ink">{title}</p>
        <p className="text-sm text-muted">{course}, {when}</p>
      </div>
      {link ? (
        <>
          <form method="post" action={`/api/sessions/${id}/start`} target="_blank">
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" size="lg" className="w-full">
              <Radio className="size-5" aria-hidden="true" />
              {s.liveStart}
            </Button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>
              <Copy className="size-4" aria-hidden="true" />
              {copied ? s.liveCopied : s.liveCopy}
            </Button>
            <SessionLinkModal id={id} current={link} />
            <span className="break-all text-xs text-muted">{link.replace("https://", "")}</span>
          </div>
        </>
      ) : (
        <form action={save} className="grid gap-2">
          <a href="https://meet.google.com/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-ink">
            <ExternalLink className="size-4" aria-hidden="true" />
            {s.liveCreate}
          </a>
          <div className="flex flex-wrap gap-2">
            <input name="meetingUrl" required inputMode="url" autoComplete="off" aria-label={s.meetingUrl} placeholder="meet.google.com/abc-defg-hij" className="min-w-0 flex-1 rounded-xl border border-[var(--card-rim)] bg-transparent px-3 py-2 text-ink" />
            <Button type="submit" disabled={pending}>{s.liveSave}</Button>
          </div>
          {state && !state.ok && <p role="alert" className="text-sm text-[var(--st-warn-fg)]">{s.meetingUrlHint}</p>}
        </form>
      )}
    </RimCard>
  );
}
