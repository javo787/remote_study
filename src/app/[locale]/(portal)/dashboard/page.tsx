import { Award, BookOpen, CheckCircle2, Clock, GraduationCap, Search } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "@/components/ui/Link";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { OverviewSkeleton } from "@/components/ui/PageSkeleton";
import { ProgressRing } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { SubjectsDonut } from "@/features/analytics/SubjectsDonut";
import { CourseCard } from "@/features/courses/CourseCard";
import { TodayPanel } from "@/features/student/TodayPanel";
import { JoinCourseCard } from "@/features/tests/StudentControls";
import { dayPart, formatKey, formatRelative } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getStudentOverview } from "@/server/dal/analytics.dal";
import { getStudentToday } from "@/server/dal/today.dal";
import { hasCourse } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";
import type { Locale, Role } from "@/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).nav.items.overview };
}

export default async function StudentOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const o = t.student.overview;
  const user = await verifySession(locale);
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <>
      <PageHeader
        title={fmt(o.greeting, { greeting: t.common.greeting[dayPart()], name: firstName })}
        subtitle={o.subtitle}
        actions={
          <ButtonLink href={withLocale(locale, "/courses")} variant="outline">
            <Search className="size-4" aria-hidden="true" />
            {t.student.courses.browse}
          </ButtonLink>
        }
      />
      {/* The header is on screen at once; the figures stream in when the database has answered. */}
      <Suspense fallback={<OverviewSkeleton cards={4} />}>
        <StudentOverviewBody locale={locale} role={user.role} />
      </Suspense>
    </>
  );
}

async function StudentOverviewBody({ locale, role }: { locale: Locale; role: Role }) {
  const t = getDictionary(locale);
  const o = t.student.overview;
  const [data, enrolled] = await Promise.all([getStudentOverview(), role === "student" ? hasCourse() : Promise.resolve(true)]);
  const today = role === "student" && enrolled ? await getStudentToday() : null;
  const lessonsTotal = data.activity.values.reduce((a, b) => a + b, 0);

  return (
    <>

      {/* A new student starts here: the code field is the first thing, and goes away once there is a course. */}
      <JoinCourseCard enrolled={enrolled} />

      {today && <TodayPanel today={today} locale={locale} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={o.kpi.enrolled} value={data.kpi.enrolled} icon={<BookOpen />} />
        <KpiStatCard label={o.kpi.completed} value={data.kpi.completed} icon={<Award />} />
        <KpiStatCard label={o.kpi.lessonsDone} value={data.kpi.lessonsDone} icon={<CheckCircle2 />} />
        <KpiStatCard label={o.kpi.watchTime} value={fmt(t.common.hours, { n: data.kpi.watchHours })} icon={<Clock />} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RimCard>
          <SectionTitle title={o.activity.title} subtitle={o.activity.subtitle} action={<span className="text-sm font-semibold text-ink tabular-nums">{fmt(o.activity.lessons, { n: lessonsTotal })}</span>} />
          <ActivityChart
            labels={data.activity.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }))}
            values={data.activity.values}
            ariaLabel={o.activity.title}
            suffix={` ${t.common.lessons}`}
          />
        </RimCard>
        <RimCard>
          <SectionTitle title={o.subjects.title} subtitle={o.subjects.subtitle} />
          {data.subjects.length > 0 ? (
            <SubjectsDonut slices={data.subjects.map((s) => ({ label: s.name, value: s.count }))} centerValue={data.kpi.enrolled} centerLabel={o.subjects.total} ariaLabel={o.subjects.title} />
          ) : (
            <EmptyState icon={<BookOpen />} title={t.common.empty} />
          )}
        </RimCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <RimCard>
          <SectionTitle title={o.progress.title} subtitle={o.progress.subtitle} />
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <ProgressRing value={data.progress.average} size={140} stroke={14}>
              <span className="text-3xl font-bold text-ink tabular-nums">{data.progress.average}%</span>
              <span className="text-xs text-muted">{o.progress.average}</span>
            </ProgressRing>
            <dl className="grid w-full flex-1 grid-cols-2 gap-3">
              <div className="rounded-2xl bg-raised p-4">
                <dt className="text-xs text-muted">{o.progress.inProgress}</dt>
                <dd className="mt-1 text-2xl font-bold text-ink tabular-nums">{data.progress.inProgress}</dd>
              </div>
              <div className="rounded-2xl bg-raised p-4">
                <dt className="text-xs text-muted">{o.progress.finished}</dt>
                <dd className="mt-1 text-2xl font-bold text-ink tabular-nums">{data.progress.finished}</dd>
              </div>
              <ButtonLink href={withLocale(locale, "/dashboard/courses/live")} variant="soft" className="col-span-2">
                {o.progress.browse}
              </ButtonLink>
            </dl>
          </div>
        </RimCard>

        <RimCard>
          <SectionTitle title={o.recent.title} subtitle={o.recent.subtitle} />
          {data.recent.length > 0 ? (
            <ul className="divide-y divide-line/70">
              {data.recent.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]">
                    <CheckCircle2 className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{r.title}</p>
                    <p className="truncate text-xs text-muted">{r.courseTitle}</p>
                  </div>
                  <div className="shrink-0 text-end text-xs text-muted">
                    <p>{formatRelative(r.at, locale)}</p>
                    <p>{fmt(t.common.minutes, { n: r.durationMin })}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<GraduationCap />} title={o.recent.empty} />
          )}
        </RimCard>
      </div>

      <section className="mt-8">
        <SectionTitle
          title={o.continue.title}
          subtitle={o.continue.subtitle}
          action={
            <Link href={withLocale(locale, "/dashboard/courses/live")} className="text-sm font-semibold text-brand-ink hover:underline">
              {t.common.viewAll}
            </Link>
          }
        />
        {data.continue.length > 0 ? (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {data.continue.map((c) => (
              <li key={c.course.id} className="flex">
                <CourseCard
                  course={c.course}
                  locale={locale}
                  href={withLocale(locale, `/dashboard/courses/${c.course.id}`)}
                  progress={c.progress}
                  footer={
                    <div>
                      {c.next && <p className="mb-2 line-clamp-1 text-xs text-muted">{fmt(o.continue.next, { title: c.next })}</p>}
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="text-muted">
                          {c.lessonsDone}/{c.total} {o.continue.lessons}
                        </span>
                        <span className="font-semibold text-ink tabular-nums">{c.progress}%</span>
                      </div>
                      <div role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100} aria-label={t.student.courses.table.progress} className="h-2 overflow-hidden rounded-full bg-[var(--st-neutral-bg)]">
                        <div className="h-full rounded-full bg-gradient-to-r from-brand to-[#ffb02e]" style={{ width: `${c.progress}%` }} />
                      </div>
                    </div>
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <RimCard pad="none">
            <EmptyState icon={<BookOpen />} title={o.continue.empty} action={<ButtonLink href={withLocale(locale, "/courses")}>{t.student.courses.browse}</ButtonLink>} />
          </RimCard>
        )}
      </section>
    </>
  );
}
