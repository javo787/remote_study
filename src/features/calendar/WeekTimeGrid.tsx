import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { eventPath, eventState, groupByDay, layoutDay } from "@/lib/calendar";
import { formatHourLabel, formatKey, formatTime, todayKey, zoned } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckMark, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon, StateLabel, stateClass } from "./EventChip";
import { ScrollOnMount } from "./ScrollOnMount";

const GRID = { firstHour: 7, lastHour: 21, row: 56 } as const; // 07:00-22:00, 56 px an hour
const COLS = "grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]";
const MAX_DEADLINES_SHOWN = 2;

/**
 * The week as a time grid, for screens wide enough for seven columns (the phone gets the agenda list instead).
 * Classes and finished lessons sit at their hour; deadlines are not "at 23:59" in any useful sense, so they go in a strip
 * under the day names instead of being pinned to the bottom edge. The grid opens at now (or the first class) so nobody
 * scrolls past seven in the morning to find today.
 */
export function WeekTimeGrid({ keys, events, locale, area, now }: { keys: string[]; events: CalendarEventDto[]; locale: Locale; area: "student" | "teacher"; now: number }) {
  const t = getDictionary(locale);
  const c = t.calendar;
  const today = todayKey();
  const hours = Array.from({ length: GRID.lastHour - GRID.firstHour + 1 }, (_, i) => GRID.firstHour + i);
  const height = hours.length * GRID.row;

  const days = new Map(groupByDay(events).map((d) => [d.key, d.events]));
  const timed = (k: string) => (days.get(k) ?? []).filter((e) => e.kind !== "assignment");
  const deadlines = (k: string) => (days.get(k) ?? []).filter((e) => e.kind === "assignment");
  const anyDeadline = keys.some((k) => deadlines(k).length > 0);

  const z = zoned(new Date(now));
  const nowTop = ((z.hour * 60 + z.minute - GRID.firstHour * 60) / 60) * GRID.row;
  const firstTop = Math.min(...keys.flatMap((k) => layoutDay(timed(k), GRID).map((p) => p.top)), Number.POSITIVE_INFINITY);
  const scrollTo = keys.includes(today) && nowTop >= 0 && nowTop <= height ? nowTop - 2 * GRID.row : Number.isFinite(firstTop) ? firstTop - GRID.row : 0;

  return (
    <div className="hidden md:block">
      <div id="week-scroll" className="scroll-thin max-h-[680px] overflow-auto">
        <div className="min-w-[760px]">
          <div className="sticky top-0 z-30 bg-surface">
            <div className={cn("grid border-b border-line/70", COLS)}>
              <div />
              {keys.map((k) => (
                <div key={k} className="px-2 py-3 text-center">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">{formatKey(k, locale, { weekday: "short" })}</p>
                  <p aria-current={k === today ? "date" : undefined} className={cn("mx-auto mt-1 inline-flex size-8 items-center justify-center rounded-full text-sm font-semibold", k === today ? "bg-brand text-[var(--on-primary)]" : "text-ink")}>
                    {formatKey(k, locale, { day: "numeric" })}
                  </p>
                </div>
              ))}
            </div>
            {anyDeadline && (
              <div className={cn("grid border-b border-line/70", COLS)}>
                <p className="flex items-center justify-end pe-2 text-[11px] text-muted">{c.deadlines}</p>
                {keys.map((k) => {
                  const list = deadlines(k);
                  return (
                    <ul key={k} className={cn("min-h-9 space-y-1 border-s border-line/60 p-1", k === today && "bg-brand/[0.04]")}>
                      {list.slice(0, MAX_DEADLINES_SHOWN).map((e) => {
                        const state = eventState(e, now);
                        return (
                          <li key={e.id}>
                            <Link
                              href={withLocale(locale, eventPath(e, area))}
                              title={`${e.title} — ${e.courseTitle}`}
                              aria-label={`${e.title}, ${e.courseTitle}, ${fmt(c.dueBy, { time: formatTime(e.at, locale) })}${c.state[state as keyof typeof c.state] ? `, ${c.state[state as keyof typeof c.state]}` : ""}`}
                              className={cn("flex items-center gap-1 truncate rounded-md border-s-2 px-1.5 py-0.5 text-[11px] font-medium hover:brightness-95", EVENT_STYLE[e.kind], stateClass(state))}
                            >
                              <EventIcon kind={e.kind} className="size-3" />
                              <span className="truncate">{e.title}</span>
                            </Link>
                          </li>
                        );
                      })}
                      {list.length > MAX_DEADLINES_SHOWN && <li className="px-1.5 text-[11px] font-semibold text-muted">{fmt(c.more, { n: list.length - MAX_DEADLINES_SHOWN })}</li>}
                    </ul>
                  );
                })}
              </div>
            )}
          </div>

          <div className={cn("relative grid", COLS)} style={{ height }}>
            <div className="relative">
              {hours.map((h, i) => (
                <span key={h} className="absolute end-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: i * GRID.row, display: i === 0 ? "none" : undefined }}>
                  {formatHourLabel(h, locale)}
                </span>
              ))}
            </div>
            {keys.map((k) => (
              <div key={k} className={cn("relative border-s border-line/60", k === today && "bg-brand/[0.04]")}>
                {hours.map((h, i) => (
                  <div key={h} className="absolute inset-x-0 border-t border-line/50" style={{ top: i * GRID.row }} />
                ))}
                {k === today && nowTop >= 0 && nowTop <= height && (
                  <div className="absolute inset-x-0 z-20 flex items-center" style={{ top: nowTop }} aria-hidden="true">
                    <span className="-ms-1 size-2 rounded-full bg-[var(--bad)]" />
                    <span className="h-px flex-1 bg-[var(--bad)]" />
                  </div>
                )}
                {layoutDay(timed(k), GRID).map((p) => {
                  const e = p.event;
                  const state = eventState(e, now);
                  const end = e.durationMin ? formatTime(new Date(Date.parse(e.at) + e.durationMin * 60_000), locale) : null;
                  const when = end ? `${formatTime(e.at, locale)}–${end}` : formatTime(e.at, locale);
                  return (
                    <Link
                      key={e.id}
                      href={withLocale(locale, eventPath(e, area))}
                      title={`${e.title} — ${e.courseTitle}${e.check ? ` — ${checkLabel(e.check, locale)}` : ""}`}
                      aria-label={`${e.title}, ${e.courseTitle}, ${formatKey(k, locale, { weekday: "long", day: "numeric", month: "long" })}, ${when}${c.state[state as keyof typeof c.state] ? `, ${c.state[state as keyof typeof c.state]}` : ""}${e.check ? `, ${checkLabel(e.check, locale)}` : ""}`}
                      className={cn("absolute z-10 overflow-hidden rounded-lg border-s-4 px-2 py-1 text-[11px] leading-tight shadow-sm transition hover:z-30 hover:brightness-95 focus-visible:z-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand", EVENT_STYLE[e.kind], stateClass(state))}
                      style={{ top: p.top + 1, height: p.height, insetInlineStart: `${(p.lane / p.lanes) * 100}%`, width: `calc(${100 / p.lanes}% - 3px)` }}
                    >
                      <span className="flex items-center gap-1 font-semibold">
                        <EventIcon kind={e.kind} className="size-3" />
                        <span className="truncate">{e.title}</span>
                        <StateLabel state={state} text={state === "live" || state === "past" ? undefined : c.state[state as keyof typeof c.state]} />
                        {e.check && <CheckMark check={e.check} locale={locale} className="ms-auto size-3 shrink-0" />}
                      </span>
                      <span className="block truncate opacity-80">{when}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <ScrollOnMount containerId="week-scroll" top={scrollTo} />
    </div>
  );
}
