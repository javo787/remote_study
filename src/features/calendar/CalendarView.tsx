import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/ui/Link";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { addDays, addMonths, formatKey, isValidKey, monthGridKeys, todayKey, weekKeys } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getCalendarEvents, getStreak, getUpcomingEvents, type CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { EVENT_STYLE, EventIcon } from "./EventChip";
import { MonthGrid } from "./MonthGrid";
import { StreakCard } from "./StreakCard";
import { UpcomingEvents } from "./UpcomingEvents";
import { WeekTimeGrid } from "./WeekTimeGrid";

/** Calendar for the signed-in user (student: sessions/deadlines/lessons; teacher: their sessions/deadlines). */
export async function CalendarView({
  locale,
  basePath,
  searchParams,
  courseHref,
  sessionHref,
}: {
  locale: Locale;
  basePath: string;
  searchParams: Record<string, string | undefined>;
  courseHref: (courseId: string) => string;
  /** Where a click on a lesson goes, when it is not the course (the teacher's calendar opens the lesson's own screen). */
  sessionHref?: (sessionId: string) => string;
}) {
  const t = getDictionary(locale);
  const user = await verifySession(locale);
  const view = searchParams.view === "month" ? "month" : "week";
  const anchor = isValidKey(searchParams.date) ? searchParams.date : todayKey();

  const keys = view === "week" ? weekKeys(anchor) : monthGridKeys(anchor);
  const [events, upcoming, streak] = await Promise.all([
    getCalendarEvents(keys[0]!, keys[keys.length - 1]!),
    getUpcomingEvents(6),
    user.role === "student" ? getStreak() : Promise.resolve(null),
  ]);

  const href = (opts: { view?: string; date?: string }) => {
    const p = new URLSearchParams();
    const v = opts.view ?? view;
    if (v !== "week") p.set("view", v);
    const d = opts.date ?? anchor;
    if (d !== todayKey()) p.set("date", d);
    const qs = p.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const step = (dir: 1 | -1) => (view === "week" ? addDays(anchor, 7 * dir) : addMonths(anchor, dir));
  const title =
    view === "week"
      ? `${formatKey(keys[0]!, locale, { month: "short", day: "numeric" })} – ${formatKey(keys[6]!, locale, { month: "short", day: "numeric", year: "numeric" })}`
      : formatKey(anchor, locale, { month: "long", year: "numeric" });
  const eventHref = (e: CalendarEventDto) => (e.kind === "lesson" ? null : e.kind === "session" && sessionHref ? sessionHref(e.id) : courseHref(e.courseId));
  const iconBtn = "inline-flex size-9 items-center justify-center rounded-xl text-ink-2 ring-1 ring-line transition hover:bg-raised";

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <RimCard pad="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 p-4 sm:px-6">
          <div className="flex items-center gap-2">
            <Link href={href({ date: step(-1) })} aria-label={t.calendar.prevPeriod} className={iconBtn}>
              <ChevronLeft className="size-4 flip-rtl" />
            </Link>
            <Link href={href({ date: step(1) })} aria-label={t.calendar.nextPeriod} className={iconBtn}>
              <ChevronRight className="size-4 flip-rtl" />
            </Link>
            <Link href={href({ date: todayKey() })} className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-semibold text-ink-2 ring-1 ring-line transition hover:bg-raised">
              {t.common.today}
            </Link>
            <h2 className="ms-2 text-base font-semibold text-ink sm:text-lg" aria-live="polite">
              {title}
            </h2>
          </div>
          <div className="inline-flex gap-1 rounded-xl bg-raised p-1" role="group" aria-label={t.calendar.title}>
            {(["week", "month"] as const).map((v) => (
              <Link
                key={v}
                href={href({ view: v })}
                aria-current={view === v ? "true" : undefined}
                className={cn("rounded-lg px-3.5 py-1.5 text-sm font-semibold transition", view === v ? "bg-surface text-brand-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
              >
                {t.common[v]}
              </Link>
            ))}
          </div>
        </div>

        {view === "week" ? (
          <WeekTimeGrid keys={keys} events={events} locale={locale} eventHref={eventHref} />
        ) : (
          <MonthGrid keys={keys} month={anchor} events={events} locale={locale} eventHref={eventHref} dayHref={(k) => href({ view: "week", date: k })} />
        )}

        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line/70 px-4 py-3 text-xs text-ink-2 sm:px-6">
          {(user.role === "student" ? (["session", "assignment", "lesson"] as const) : (["session", "assignment"] as const)).map((k) => (
            <li key={k} className="inline-flex items-center gap-1.5">
              <span className={cn("inline-flex size-5 items-center justify-center rounded-md", EVENT_STYLE[k].split(" border-")[0])}>
                <EventIcon kind={k} className="size-3" />
              </span>
              {k === "session" ? t.calendar.liveSession : k === "assignment" ? t.calendar.assignmentDue : t.calendar.lessonDone}
            </li>
          ))}
        </ul>
      </RimCard>

      <div className="space-y-6">
        {streak && <StreakCard days={streak.days} last7={streak.last7} locale={locale} />}
        <UpcomingEvents events={upcoming} locale={locale} role={user.role} courseHref={courseHref} />
      </div>
    </div>
  );
}
