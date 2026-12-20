import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { formatKey, formatTime, todayKey, zoned } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckMark, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon } from "./EventChip";

export function MonthGrid({
  keys,
  month,
  events,
  locale,
  eventHref,
  dayHref,
}: {
  keys: string[];
  /** Any key inside the month being shown (YYYY-MM-DD) */
  month: string;
  events: CalendarEventDto[];
  locale: Locale;
  eventHref: (e: CalendarEventDto) => string | null;
  dayHref: (key: string) => string;
}) {
  const t = getDictionary(locale);
  const today = todayKey();
  const byDay = new Map<string, CalendarEventDto[]>();
  for (const e of events) {
    const k = zoned(new Date(e.at)).key;
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }

  return (
    <div className="scroll-thin overflow-x-auto">
      <div className="min-w-[680px]">
        <div className="grid grid-cols-7 border-b border-line/70">
          {keys.slice(0, 7).map((k) => (
            <p key={k} className="px-2 py-3 text-center text-xs font-medium uppercase tracking-wide text-muted">
              {formatKey(k, locale, { weekday: "short" })}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {keys.map((k) => {
            const inMonth = k.slice(0, 7) === month.slice(0, 7);
            const day = byDay.get(k) ?? [];
            return (
              <div key={k} className={cn("min-h-28 border-b border-s border-line/60 p-1.5", !inMonth && "bg-raised/50 text-muted", k === today && "bg-brand/[0.05]")}>
                <Link
                  href={dayHref(k)}
                  className={cn("inline-flex size-7 items-center justify-center rounded-full text-xs font-semibold transition hover:bg-raised", k === today ? "bg-brand text-[var(--on-primary)] hover:bg-brand" : inMonth ? "text-ink" : "text-muted")}
                >
                  {formatKey(k, locale, { day: "numeric" })}
                </Link>
                <ul className="mt-1 space-y-1">
                  {day.slice(0, 3).map((e) => {
                    const href = eventHref(e);
                    const cls = cn("flex items-center gap-1 truncate rounded-md border-s-2 px-1.5 py-0.5 text-[11px] font-medium", EVENT_STYLE[e.kind]);
                    const body = (
                      <>
                        <EventIcon kind={e.kind} className="size-3" />
                        <span className="truncate">
                          {formatTime(e.at, locale)} {e.title}
                        </span>
                        {e.check && <CheckMark check={e.check} locale={locale} className="ms-auto size-3 shrink-0" />}
                      </>
                    );
                    const label = `${e.title} — ${e.courseTitle}${e.check ? ` — ${checkLabel(e.check, locale)}` : ""}`;
                    return (
                      <li key={e.id}>
                        {href ? (
                          <Link href={href} className={cls} title={label}>
                            {body}
                          </Link>
                        ) : (
                          <span className={cls} title={label}>
                            {body}
                          </span>
                        )}
                      </li>
                    );
                  })}
                  {day.length > 3 && (
                    <li>
                      <Link href={dayHref(k)} className="px-1.5 text-[11px] font-semibold text-brand-ink hover:underline">
                        {fmt(t.calendar.more, { n: day.length - 3 })}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
