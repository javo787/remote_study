import { NextLessons } from "@/features/calendar/NextLessons";
import { Suspense } from "react";
import { BookOpen, CalendarClock, Layers, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { OverviewSkeleton } from "@/components/ui/PageSkeleton";
import { RimCard } from "@/components/ui/RimCard";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { SubjectsDonut } from "@/features/analytics/SubjectsDonut";
import { dayPart, formatDateTime, formatKey, formatRelative } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getTeacherOverview } from "@/server/dal/analytics.dal";
import { resolveLocale } from "@/server/locale";
import type { Locale } from "@/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).nav.items.overview };
}

export default async function TeacherOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const o = t.teacher.overview;
  const user = await verifySession(locale);

  return (
    <>
      <PageHeader title={fmt(o.greeting, { greeting: t.common.greeting[dayPart()], name: user.name.split(" ")[0] ?? user.name })} subtitle={o.subtitle} />
      {/* The header is on screen at once; the figures stream in when the database has answered. */}
      <Suspense fallback={<OverviewSkeleton cards={3} />}>
        <TeacherOverviewBody locale={locale} />
      </Suspense>
    </>
  );
}

async function TeacherOverviewBody({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const o = t.teacher.overview;
  const d = await getTeacherOverview();
  const vs = t.common.vsLastWeek;
  const maxTop = Math.max(1, ...d.top.map((c) => c.count));
  const newTotal = d.activity.values.reduce((a, b) => a + b, 0);

  return (
    <>
      <NextLessons locale={locale} lessons={d.next} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiStatCard label={o.kpi.courses} value={d.kpi.courses} icon={<BookOpen />} deltaPct={d.delta.courses.pct} deltaLabel={vs} />
        <KpiStatCard label={o.kpi.students} value={d.kpi.students} icon={<Users />} deltaPct={d.delta.students.pct} deltaLabel={vs} />
        <KpiStatCard label={o.kpi.enrolments} value={d.kpi.enrolments} icon={<Layers />} deltaPct={d.delta.enrolments.pct} deltaLabel={vs} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RimCard>
          <SectionTitle title={o.activity.title} subtitle={o.activity.subtitle} action={<span className="text-sm font-semibold text-ink tabular-nums">{fmt(o.activity.enrolments, { n: newTotal })}</span>} />
          <ActivityChart labels={d.activity.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }))} values={d.activity.values} ariaLabel={o.activity.title} />
        </RimCard>
        <RimCard>
          <SectionTitle title={o.categories.title} subtitle={o.categories.subtitle} />
          {d.categories.length > 0 ? (
            <SubjectsDonut slices={d.categories.map((c) => ({ label: c.name, value: c.count }))} centerLabel={o.categories.total} ariaLabel={o.categories.title} />
          ) : (
            <EmptyState icon={<Layers />} title={t.common.empty} />
          )}
        </RimCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <RimCard>
          <SectionTitle title={o.recent.title} subtitle={o.recent.subtitle} />
          {d.recent.length > 0 ? (
            <ul className="divide-y divide-line/70">
              {d.recent.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <Avatar src={r.student.avatar} name={r.student.name} hue={r.student.hue} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{r.student.name}</p>
                    <p className="truncate text-xs text-muted">{r.courseTitle}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{formatRelative(r.at, locale)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t.common.empty}</p>
          )}
        </RimCard>

        <RimCard>
          <SectionTitle title={o.top.title} subtitle={o.top.subtitle} />
          {d.top.length > 0 ? (
            <ol className="space-y-4">
              {d.top.map((c, i) => (
                <li key={c.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <Link href={withLocale(locale, `/teacher/courses/${c.id}`)} className="min-w-0 truncate font-medium text-ink hover:text-brand-ink hover:underline">
                      <span className="me-2 text-muted tabular-nums">{i + 1}.</span>
                      {c.title}
                    </Link>
                    <span className="shrink-0 font-semibold text-ink tabular-nums">{c.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--st-neutral-bg)]" role="presentation">
                    <div className="h-full rounded-full" style={{ width: `${(c.count / maxTop) * 100}%`, background: `hsl(${c.hue} 85% 55%)` }} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">{t.common.empty}</p>
          )}
        </RimCard>

        <RimCard className="lg:col-span-2 xl:col-span-1">
          <SectionTitle title={o.today.title} subtitle={o.today.subtitle} />
          {d.upcoming.length > 0 ? (
            <ul className="space-y-3">
              {d.upcoming.map((s) => (
                <li key={s.id} className="flex gap-3 rounded-2xl bg-raised p-3.5">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand">
                    <CalendarClock className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{s.title}</p>
                    <p className="truncate text-xs text-muted">{s.courseTitle}</p>
                    <p className="mt-1 text-xs text-ink-2">
                      {formatDateTime(s.startsAt, locale)} · {fmt(t.common.minutes, { n: s.durationMin })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{o.today.empty}</p>
          )}
        </RimCard>
      </div>
    </>
  );
}
