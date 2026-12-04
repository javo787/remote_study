import Link from "@/components/ui/Link";
import { Button } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale, Role } from "@/types";
import { EVENT_STYLE, EventIcon } from "./EventChip";
import { MarkSubmittedButton } from "./MarkSubmittedButton";

export function UpcomingEvents({ events, locale, role, courseHref }: { events: CalendarEventDto[]; locale: Locale; role: Role; courseHref: (courseId: string) => string }) {
  const t = getDictionary(locale);
  const now = Date.now();
  return (
    <RimCard>
      <SectionTitle title={t.calendar.upcoming} />
      {events.length === 0 ? (
        <p className="text-sm text-muted">{t.calendar.nothingUpcoming}</p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => {
            const soon = e.kind === "session" && new Date(e.at).getTime() - now <= 15 * 60_000;
            return (
              <li key={e.id} className="rounded-2xl bg-raised p-3.5">
                <div className="flex items-start gap-3">
                  <span className={cn("mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full", EVENT_STYLE[e.kind].split(" border-")[0])}>
                    <EventIcon kind={e.kind} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{e.title}</p>
                    <Link href={courseHref(e.courseId)} className="block truncate text-xs text-muted hover:text-brand-ink hover:underline">
                      {e.courseTitle}
                    </Link>
                    <p className="mt-1 text-xs text-ink-2">
                      {e.kind === "assignment" ? fmt(t.calendar.dueBy, { time: `${formatDate(e.at, locale, { month: "short", day: "numeric" })}, ${formatTime(e.at, locale)}` }) : `${formatDate(e.at, locale, { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(e.at, locale)}`}
                    </p>
                  </div>
                </div>
                <div className="mt-3 ps-11">
                  {e.kind === "assignment" && role === "student" && <MarkSubmittedButton assignmentId={e.id} />}
                  {e.kind === "session" && (
                    <Button size="sm" variant={soon ? "solid" : "outline"} disabled={!soon}>
                      {t.calendar.join}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </RimCard>
  );
}
