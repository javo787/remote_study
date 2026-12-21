import { ButtonLink } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { cn } from "@/lib/cn";
import { eventPath, eventState } from "@/lib/calendar";
import { formatDate, formatRelative, formatTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckLine, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon, StateLabel } from "./EventChip";

/** What is next, soonest first, each one a link to where it is dealt with. */
export function UpcomingEvents({ events, locale, area, now }: { events: CalendarEventDto[]; locale: Locale; area: "student" | "teacher"; now: number }) {
  const t = getDictionary(locale);
  const c = t.calendar;
  return (
    <RimCard>
      <SectionTitle title={c.upcoming} />
      {events.length === 0 ? (
        <p className="text-sm text-muted">{c.nothingUpcoming}</p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => {
            const state = eventState(e, now);
            const day = formatDate(e.at, locale, e.kind === "assignment" ? { month: "short", day: "numeric" } : { weekday: "short", month: "short", day: "numeric" });
            const when = `${day}, ${formatTime(e.at, locale)}`;
            // A student with a check to do gets a button to it; everybody else a line saying how it stands.
            const takeIt = area === "student" && e.check?.kind === "mine" && (e.check.state === "open" || e.check.state === "inProgress");
            return (
              <li key={e.id} className="rounded-2xl bg-raised p-3.5">
                <div className="flex items-start gap-3">
                  <span className={cn("mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full", EVENT_STYLE[e.kind].split(" border-")[0])}>
                    <EventIcon kind={e.kind} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={withLocale(locale, eventPath(e, area))} className="min-w-0 truncate text-sm font-semibold text-ink hover:text-brand-ink hover:underline">
                        {e.title}
                      </Link>
                      <StateLabel state={state} text={c.state[state as keyof typeof c.state]} />
                    </div>
                    <p className="truncate text-xs text-muted">{e.courseTitle}</p>
                    <p className="mt-1 text-xs text-ink-2">
                      {e.kind === "assignment" ? fmt(c.dueBy, { time: when }) : when}
                      <span className="text-muted"> · {formatRelative(e.at, locale, now)}</span>
                    </p>
                    {e.check && !takeIt && <CheckLine check={e.check} locale={locale} className="mt-1.5 text-ink-2" />}
                  </div>
                </div>
                {takeIt && e.check && (
                  <div className="mt-3 ps-11">
                    <ButtonLink href={withLocale(locale, `/dashboard/tests/${e.check.testId}`)} size="sm" variant="soft">
                      {checkLabel(e.check, locale)}
                    </ButtonLink>
                  </div>
                )}
                {e.kind === "assignment" && area === "student" && (
                  <div className="mt-3 ps-11">
                    <ButtonLink href={withLocale(locale, `/dashboard/assignments/${e.id}`)} size="sm" variant="soft">
                      {e.work === "returned" ? t.homework.turnInAgain : t.homework.turnIn}
                    </ButtonLink>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </RimCard>
  );
}
