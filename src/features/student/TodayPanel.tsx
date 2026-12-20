import { CalendarClock, CheckCircle2, ClipboardList, FileCheck2, PlayCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { RimCard } from "@/components/ui/RimCard";
import { StreakCard } from "@/features/calendar/StreakCard";
import { formatDate, formatRelative, formatTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { TodayDto } from "@/server/dal/today.dal";
import type { Locale } from "@/types";

function Row({ href, icon, title, sub, badge }: { href: string; icon: React.ReactNode; title: string; sub: string; badge?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 rounded-2xl bg-raised px-3.5 py-3 transition hover:ring-2 hover:ring-brand/40">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{title}</span>
          <span className="block truncate text-xs text-muted">{sub}</span>
        </span>
        {badge}
      </Link>
    </li>
  );
}

/**
 * What the student has to do now, in the order to do it. It replaces "look at your charts" as the first thing on the
 * page: the class that is starting, work that was sent back or is late, work due soon, the lesson to watch, the test.
 */
export function TodayPanel({ today, locale }: { today: TodayDto; locale: Locale }) {
  const t = getDictionary(locale);
  const a = t.student.today;
  const to = (path: string) => withLocale(locale, path);

  return (
    <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <RimCard>
        <h2 className="text-lg font-bold text-ink">{a.title}</h2>
        {today.clear ? (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[var(--st-ok-bg)] p-4 text-[var(--st-ok-fg)]">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{a.clear}</p>
              <p className="mt-0.5 text-sm">{a.clearHint}</p>
            </div>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {today.nextClass && (
              <Row
                href={to("/dashboard/calendar")}
                icon={<CalendarClock className="size-5" aria-hidden="true" />}
                title={`${today.nextClass.title} · ${today.nextClass.courseTitle}`}
                sub={today.nextClass.live ? a.classLive : fmt(a.classAt, { when: `${formatDate(today.nextClass.startsAt, locale)}, ${formatTime(today.nextClass.startsAt, locale)}`, rel: formatRelative(today.nextClass.startsAt, locale) })}
                badge={<Badge tone={today.nextClass.live ? "bad" : "info"} dot>{today.nextClass.live ? a.live : a.classBadge}</Badge>}
              />
            )}
            {today.work.map((w) => (
              <Row
                key={w.id}
                href={to(`/dashboard/assignments/${w.id}`)}
                icon={<ClipboardList className="size-5" aria-hidden="true" />}
                title={w.title}
                sub={`${w.courseTitle} · ${fmt(a.dueOn, { date: `${formatDate(w.dueAt, locale)}, ${formatTime(w.dueAt, locale)}` })}`}
                badge={<Badge tone={w.kind === "due" ? "warn" : "bad"}>{a.workKind[w.kind]}</Badge>}
              />
            ))}
            {today.lessons.map((l) => (
              <Row
                key={l.courseId}
                href={to(`/dashboard/courses/${l.courseId}`)}
                icon={<PlayCircle className="size-5" aria-hidden="true" />}
                title={l.title}
                sub={`${l.courseTitle} · ${fmt(t.common.minutes, { n: l.durationMin })}`}
                badge={<Badge tone="brand">{a.lesson}</Badge>}
              />
            ))}
            {today.tests.map((x) => (
              <Row
                key={x.id}
                href={to(`/dashboard/tests/${x.id}`)}
                icon={<FileCheck2 className="size-5" aria-hidden="true" />}
                title={x.title}
                sub={x.courseTitle}
                badge={<Badge tone={x.inProgress || x.retake ? "warn" : "info"}>{x.inProgress ? a.testInProgress : x.retake ? a.testRetake : a.test}</Badge>}
              />
            ))}
          </ul>
        )}
      </RimCard>
      <StreakCard days={today.streak.days} last7={today.streak.last7} locale={locale} />
    </div>
  );
}
