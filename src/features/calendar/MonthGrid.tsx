import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { eventPath, eventState, groupByDay } from "@/lib/calendar";
import { formatKey, formatTime, todayKey } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckMark, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon, stateClass } from "./EventChip";

const DOT = { session: "bg-brand", assignment: "bg-[var(--st-warn-fg)]", lesson: "bg-[var(--st-ok-fg)]" } as const;

/**
 * The month. On a phone a day is a small square with coloured dots (a class, a deadline, a lesson, red for a deadline
 * that has passed) and a tap opens that week's list; from a tablet up the days are wide enough to name the events.
 */
export function MonthGrid({ keys, month, events, locale, area, now, dayHref }: { keys: string[]; month: string; events: CalendarEventDto[]; locale: Locale; area: "student" | "teacher"; now: number; dayHref: (key: string) => string }) {
  const t = getDictionary(locale);
  const c = t.calendar;
  const today = todayKey();
  const byDay = new Map(groupByDay(events).map((d) => [d.key, d.events]));
  const heads = keys.slice(0, 7);

  return (
    <>
      {/* Phone */}
      <div className="md:hidden">
        <div className="grid grid-cols-7 border-b border-line/70">
          {heads.map((k) => (
            <p key={k} className="py-2 text-center text-[11px] font-medium uppercase text-muted">
              {formatKey(k, locale, { weekday: "narrow" })}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7 p-1.5">
          {keys.map((k) => {
            const inMonth = k.slice(0, 7) === month.slice(0, 7);
            const day = byDay.get(k) ?? [];
            return (
              <Link
                key={k}
                href={dayHref(k)}
                aria-label={`${formatKey(k, locale, { weekday: "long", day: "numeric", month: "long" })}${day.length ? `, ${fmt(c.eventsN, { n: day.length })}` : ""}`}
                aria-current={k === today ? "date" : undefined}
                className={cn("flex min-h-12 flex-col items-center gap-1 rounded-xl py-1.5 text-sm font-semibold transition hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand", !inMonth && "text-muted/60", k === today && "bg-brand/10")}
              >
                <span className={cn("inline-flex size-7 items-center justify-center rounded-full", k === today ? "bg-brand text-[var(--on-primary)]" : inMonth ? "text-ink" : "")}>{formatKey(k, locale, { day: "numeric" })}</span>
                <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                  {day.slice(0, 3).map((e) => (
                    <span key={e.id} className={cn("size-1.5 rounded-full", eventState(e, now) === "overdue" ? "bg-[var(--bad)]" : DOT[e.kind])} />
                  ))}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Tablet and up */}
      <div className="scroll-thin hidden overflow-x-auto md:block">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 border-b border-line/70">
            {heads.map((k) => (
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
                    aria-current={k === today ? "date" : undefined}
                    className={cn("inline-flex size-7 items-center justify-center rounded-full text-xs font-semibold transition hover:bg-raised", k === today ? "bg-brand text-[var(--on-primary)] hover:bg-brand" : inMonth ? "text-ink" : "text-muted")}
                  >
                    {formatKey(k, locale, { day: "numeric" })}
                  </Link>
                  <ul className="mt-1 space-y-1">
                    {day.slice(0, 3).map((e) => (
                      <li key={e.id}>
                        <Link href={withLocale(locale, eventPath(e, area))} title={`${e.title} — ${e.courseTitle}${e.check ? ` — ${checkLabel(e.check, locale)}` : ""}`} className={cn("flex items-center gap-1 truncate rounded-md border-s-2 px-1.5 py-0.5 text-[11px] font-medium hover:brightness-95", EVENT_STYLE[e.kind], stateClass(eventState(e, now)))}>
                          <EventIcon kind={e.kind} className="size-3" />
                          <span className="truncate">
                            {formatTime(e.at, locale)} {e.title}
                          </span>
                          {e.check && <CheckMark check={e.check} locale={locale} className="ms-auto size-3 shrink-0" />}
                        </Link>
                      </li>
                    ))}
                    {day.length > 3 && (
                      <li>
                        <Link href={dayHref(k)} className="px-1.5 text-[11px] font-semibold text-brand-ink hover:underline">
                          {fmt(c.more, { n: day.length - 3 })}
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
    </>
  );
}
