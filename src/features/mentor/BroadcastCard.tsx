"use client";

import { ClipboardCheck, Clock, Radio, Tv } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, withLocale } from "@/lib/i18n";
import type { BroadcastDto } from "@/server/dal/broadcast.dal";

type Phase = "noLink" | "early" | "ready" | "over";

const MIN = 60_000;

/**
 * One lesson with its "Start broadcast" button. The button is a plain form that posts to the server and opens the
 * meeting in a new tab, so the meeting address is never in this page. The server checks the time again, so the
 * disabled state here is only a courtesy.
 */
/** Dates and times arrive already formatted by the server: Node and the browser disagree on some locales (Tajik, Uzbek). */
export interface BroadcastTexts {
  when: string;
  opensAt: string;
  startedAt: string | null;
}

export function BroadcastCard({ s, texts, serverNow, earlyMin, lateMin }: { s: BroadcastDto; texts: BroadcastTexts; serverNow: number; earlyMin: number; lateMin: number }) {
  const { t, locale } = useI18n();
  const m = t.mentor;
  const router = useRouter();
  // The phone's clock may be off; keep the distance to the server's clock and add it back.
  const [skew] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const tick = () => setNow(Date.now() + skew);
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [skew]);

  const start = Date.parse(s.startsAt);
  const end = start + s.durationMin * MIN;
  const opensAt = start - earlyMin * MIN;
  let phase: Phase = "ready";
  if (now > end + lateMin * MIN) phase = "over";
  else if (!s.provider) phase = "noLink";
  else if (now < opensAt) phase = "early";

  const live = !!s.startedAt && phase !== "over";

  return (
    <RimCard className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-brand-dim text-brand-ink" aria-hidden="true">
          <Tv className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold text-ink">{s.title}</p>
          <p className="text-[13px] text-muted">{s.courseTitle}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {texts.when} · {fmt(t.common.minutes, { n: s.durationMin })}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {live && (
              <Badge tone="ok" dot>
                {m.live}
              </Badge>
            )}
            {texts.startedAt && <span className="text-xs text-muted">{fmt(m.startedAt, { time: texts.startedAt })}</span>}
            {phase === "noLink" && <span className="text-xs font-medium text-[var(--st-warn-fg)]">{m.noLinkHint}</span>}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
        {phase === "over" ? (
          <Badge tone="neutral">{m.over}</Badge>
        ) : phase === "ready" ? (
          <>
            <form method="post" action={`/api/sessions/${s.id}/start`} target="_blank" onSubmit={() => window.setTimeout(() => router.refresh(), 2500)}>
              <input type="hidden" name="locale" value={locale} />
              <Button type="submit" size="lg" className="w-full">
                <Radio className="size-4" aria-hidden="true" />
                {s.startedAt ? m.rejoin : m.start}
              </Button>
            </form>
            {!s.startedAt && <p className="max-w-56 text-xs text-muted sm:text-end">{m.tvHint}</p>}
          </>
        ) : (
          <>
            <Button size="lg" disabled className="w-full">
              <Radio className="size-4" aria-hidden="true" />
              {m.start}
            </Button>
            <p className="text-xs text-muted sm:text-end">{phase === "early" ? fmt(m.opensAt, { time: texts.opensAt }) : m.noLink}</p>
          </>
        )}
        {now >= opensAt && (
          <ButtonLink href={withLocale(locale, `/mentor/attendance/${s.id}`)} variant="outline" className="w-full">
            <ClipboardCheck className="size-4" aria-hidden="true" />
            {m.attendance.open}
            <span className="tabular-nums text-muted">{s.attendance.marked}/{s.attendance.total}</span>
          </ButtonLink>
        )}
      </div>
    </RimCard>
  );
}
