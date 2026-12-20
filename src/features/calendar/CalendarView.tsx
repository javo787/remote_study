import { cn } from "@/lib/cn";
import { RimCard } from "@/components/ui/RimCard";
import { parseCalendarParams } from "@/lib/calendar";
import { addDays, addMonths, formatKey, monthGridKeys, todayKey, weekKeys } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getCalendarBundle, getStreak } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { AgendaList } from "./AgendaList";
import { CalendarToolbar } from "./CalendarToolbar";
import { CourseFilter } from "./CourseFilter";
import { EVENT_STYLE, EventIcon } from "./EventChip";
import { MonthGrid } from "./MonthGrid";
import { StreakCard } from "./StreakCard";
import { UpcomingEvents } from "./UpcomingEvents";
import { WeekTimeGrid } from "./WeekTimeGrid";

/**
 * The calendar page for the signed-in user: a student sees classes, deadlines and the lessons they finished; a teacher
 * sees classes and deadlines. `area` decides where a click goes (the student's own work, the teacher's register and review).
 * One data call serves the period, the "Upcoming" list and the course filter.
 */
export async function CalendarView({ locale, basePath, searchParams, area }: { locale: Locale; basePath: string; searchParams: Record<string, string | undefined>; area: "student" | "teacher" }) {
  const t = getDictionary(locale);
  const c = t.calendar;
  const user = await verifySession(locale);
  const today = todayKey();
  const params = parseCalendarParams(searchParams, today);
  const { view, anchor } = params;

  const keys = view === "week" ? weekKeys(anchor) : monthGridKeys(anchor);
  const [bundle, streak] = await Promise.all([
    getCalendarBundle({ fromKey: keys[0]!, toKey: keys[keys.length - 1]!, courseId: params.course }),
    user.role === "student" ? getStreak() : Promise.resolve(null),
  ]);
  const now = Date.now();
  // A course the viewer does not have is dropped, not remembered in every link.
  const course = bundle.courses.some((x) => x.id === params.course) ? params.course : undefined;

  const href = (opts: { view?: string; date?: string; course?: string | null } = {}) => {
    const p = new URLSearchParams();
    const v = opts.view ?? view;
    if (v !== "week") p.set("view", v);
    const d = opts.date ?? anchor;
    if (d !== today) p.set("date", d);
    const co = opts.course === undefined ? course : (opts.course ?? undefined);
    if (co) p.set("course", co);
    const qs = p.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const step = (dir: 1 | -1) => (view === "week" ? addDays(anchor, 7 * dir) : addMonths(anchor, dir));
  const title =
    view === "week"
      ? `${formatKey(keys[0]!, locale, { month: "short", day: "numeric" })} – ${formatKey(keys[6]!, locale, { month: "short", day: "numeric", year: "numeric" })}`
      : formatKey(anchor, locale, { month: "long", year: "numeric" });
  const legend = user.role === "student" ? (["session", "assignment", "lesson"] as const) : (["session", "assignment"] as const);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <RimCard pad="none" className="overflow-hidden">
        <CalendarToolbar
          title={title}
          prevHref={href({ date: step(-1) })}
          nextHref={href({ date: step(1) })}
          todayHref={href({ date: today })}
          views={(["week", "month"] as const).map((v) => ({ key: v, label: t.common[v], href: href({ view: v }), active: view === v }))}
          labels={{ prev: c.prevPeriod, next: c.nextPeriod, today: t.common.today, views: c.title }}
        />
        <CourseFilter courses={bundle.courses} active={course} hrefFor={(id) => href({ course: id ?? null })} labels={{ all: c.allCourses, filter: c.courseFilter }} />

        {view === "week" ? (
          <>
            <div className="md:hidden">
              <AgendaList keys={keys} events={bundle.events} locale={locale} area={area} now={now} />
            </div>
            <WeekTimeGrid keys={keys} events={bundle.events} locale={locale} area={area} now={now} />
          </>
        ) : (
          <MonthGrid keys={keys} month={anchor} events={bundle.events} locale={locale} area={area} now={now} dayHref={(k) => `${href({ view: "week", date: k })}#day-${k}`} />
        )}

        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line/70 px-4 py-3 text-xs text-ink-2 sm:px-6">
          {legend.map((k) => (
            <li key={k} className="inline-flex items-center gap-1.5">
              <span className={cn("inline-flex size-5 items-center justify-center rounded-md", EVENT_STYLE[k].split(" border-")[0])}>
                <EventIcon kind={k} className="size-3" />
              </span>
              {k === "session" ? c.liveSession : k === "assignment" ? c.assignmentDue : c.lessonDone}
            </li>
          ))}
        </ul>
      </RimCard>

      <div className="space-y-6">
        {streak && <StreakCard days={streak.days} last7={streak.last7} locale={locale} />}
        <UpcomingEvents events={bundle.upcoming} locale={locale} area={area} now={now} />
      </div>
    </div>
  );
}
