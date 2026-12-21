import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { dayWord, eventPath, eventState, groupByDay } from "@/lib/calendar";
import { formatKey, formatTime, todayKey } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckLine, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon, StateLabel, stateClass } from "./EventChip";

/**
 * The week as a list, day under day: what a phone screen can actually show. The seven-column time grid needs 760 px,
 * which on a phone means sideways scrolling and unreadable columns, and most of our students open this on a phone.
 */
export function AgendaList({ keys, events, locale, area, now }: { keys: string[]; events: CalendarEventDto[]; locale: Locale; area: "student" | "teacher"; now: number }) {
  const t = getDictionary(locale);
  const c = t.calendar;
  const today = todayKey();
  const days = groupByDay(events).filter((d) => d.key >= keys[0]! && d.key <= keys[keys.length - 1]!);

  if (days.length === 0) return <p className="px-4 py-10 text-center text-sm text-muted sm:px-6">{c.agendaEmpty}</p>;

  return (
    <div className="divide-y divide-line/70">
      {days.map((day) => {
        const word = dayWord(day.key, today);
        const long = formatKey(day.key, locale, { weekday: "long", day: "numeric", month: "long" });
        return (
          <section key={day.key} id={`day-${day.key}`} aria-labelledby={`h-${day.key}`} className="scroll-mt-24 px-4 py-4 sm:px-6">
            <h3 id={`h-${day.key}`} className={cn("mb-3 flex flex-wrap items-baseline gap-x-2 text-sm font-bold", day.key === today ? "text-brand-ink" : "text-ink")} aria-current={day.key === today ? "date" : undefined}>
              {word ? c[word === "today" ? "todayWord" : "tomorrow"] : null}
              <span className={cn(word ? "text-xs font-medium text-muted" : "")}>{long}</span>
            </h3>
            <ul className="space-y-2">
              {day.events.map((e) => {
                const state = eventState(e, now);
                const end = e.kind === "session" && e.durationMin ? formatTime(new Date(Date.parse(e.at) + e.durationMin * 60_000), locale) : null;
                const when = e.kind === "assignment" ? fmt(c.dueBy, { time: formatTime(e.at, locale) }) : end ? `${formatTime(e.at, locale)}–${end}` : formatTime(e.at, locale);
                const label = `${e.title}, ${e.courseTitle}, ${long}, ${when}${c.state[state as keyof typeof c.state] ? `, ${c.state[state as keyof typeof c.state]}` : ""}${e.check ? `, ${checkLabel(e.check, locale)}` : ""}`;
                return (
                  <li key={e.id}>
                    <Link href={withLocale(locale, eventPath(e, area))} aria-label={label} className={cn("flex items-stretch gap-3 rounded-2xl border-s-4 p-3 transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand", EVENT_STYLE[e.kind], stateClass(state))}>
                      <span className="flex w-16 shrink-0 flex-col justify-center text-xs font-semibold tabular-nums">
                        <span>{e.kind === "assignment" ? c.dueShort : formatTime(e.at, locale)}</span>
                        {e.kind === "assignment" ? <span>{formatTime(e.at, locale)}</span> : end && <span className="font-normal opacity-80">{end}</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          <EventIcon kind={e.kind} className="size-4" />
                          <span className="truncate">{e.title}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs opacity-80">{e.courseTitle}</span>
                        {e.check && <CheckLine check={e.check} locale={locale} className="mt-1" />}
                      </span>
                      <StateLabel state={state} text={c.state[state as keyof typeof c.state]} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
