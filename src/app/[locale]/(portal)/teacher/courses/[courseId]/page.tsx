import { ArrowLeft, Plus, Star, Users, Video } from "lucide-react";
import { UploadButton } from "@/features/media/UploadButton";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { CourseCover } from "@/components/ui/CourseCover";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { KIND_ICON } from "@/features/library/MaterialCard";
import { formatCurrency, formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getManagedCourse, type ManagedCourseDetail } from "@/server/dal/courses.dal";
import { listManagedMaterials } from "@/server/dal/library.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(courseId: string): Promise<ManagedCourseDetail> {
  try {
    return await getManagedCourse(courseId);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; courseId: string }> }): Promise<Metadata> {
  const { courseId } = await params;
  const course = await load(courseId).catch(() => null);
  return { title: course?.title };
}

export default async function TeacherCourseDetailPage({ params, searchParams }: { params: Promise<{ locale: string; courseId: string }>; searchParams: Promise<{ created?: string }> }) {
  const { courseId } = await params;
  const locale = await resolveLocale(params);
  const { created } = await searchParams;
  const t = getDictionary(locale);
  const d = t.teacher.detail;
  const course = await load(courseId);
  const materials = await listManagedMaterials({ courseId });
  const showPrice = await arePaymentsEnabled();

  return (
    <>
      <Link href={withLocale(locale, "/teacher/courses")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {d.back}
      </Link>

      {(created === "submitted" || created === "draft") && <Alert tone="ok" className="mb-5">{created === "submitted" ? t.teacher.new.submitted : t.teacher.new.draftSaved}</Alert>}
      {course.status === "rejected" && course.rejectionReason && (
        <Alert tone="bad" className="mb-5">
          <p className="font-semibold">{d.rejectionReason}</p>
          <p className="mt-0.5 font-normal">{course.rejectionReason}</p>
        </Alert>
      )}

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {course.title}
            <Badge tone={STATUS_TONE[course.status] ?? "neutral"} dot>
              {t.status[course.status]}
            </Badge>
          </span>
        }
        subtitle={course.summary}
        actions={
          <ButtonLink href={withLocale(locale, `/teacher/courses/${course.id}/students`)} variant="outline">
            <Users className="size-4" aria-hidden="true" />
            {d.students}
          </ButtonLink>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiStatCard label={d.stats.students} value={course.enrolledCount} icon={<Users />} />
        <KpiStatCard label={d.stats.rating} value={course.rating > 0 ? course.rating.toFixed(1) : "–"} icon={<Star />} />
        <KpiStatCard label={d.stats.lessons} value={course.lessons} icon={<Video />} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <RimCard>
          <SectionTitle title={d.curriculum} />
          {course.modules.length === 0 ? (
            <p className="text-sm text-muted">{t.common.empty}</p>
          ) : (
            <ol className="space-y-4">
              {course.modules.map((m, i) => (
                <li key={m.id} className="rounded-2xl ring-1 ring-line/70">
                  <p className="flex items-center gap-3 border-b border-line/70 px-4 py-3 font-semibold text-ink">
                    <span className="inline-flex size-7 items-center justify-center rounded-full bg-brand-dim text-xs text-brand-ink">{i + 1}</span>
                    {m.title}
                  </p>
                  <ul className="divide-y divide-line/60">
                    {m.lessons.map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                        <span className="min-w-0 truncate text-ink-2">{l.title}</span>
                        <span className="shrink-0 text-xs text-muted">
                          {t.student.course.kinds[l.kind]} · {fmt(t.common.minutes, { n: l.durationMin })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </RimCard>

        <div className="space-y-6">
          <RimCard>
            <SectionTitle
              title={t.library.courseMaterials}
              action={
                <Link href={withLocale(locale, `/teacher/library?course=${course.id}`)} className="text-sm font-semibold text-brand-ink hover:underline">
                  {t.common.viewAll}
                </Link>
              }
            />
            {materials.length ? (
              <ul className="space-y-2">
                {materials.slice(0, 5).map((m) => {
                  const Icon = KIND_ICON[m.kind];
                  return (
                    <li key={m.id} className="flex items-center gap-2.5 text-sm">
                      <Icon className="size-4 shrink-0 text-brand" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-ink-2">{m.title}</span>
                      {!m.published && <Badge tone="neutral">{t.library.status.hidden}</Badge>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t.library.emptyTeacher}</p>
            )}
            {course.status !== "archived" && (
              <ButtonLink href={withLocale(locale, `/teacher/library/new?course=${course.id}`)} variant="soft" className="mt-4 w-full">
                <Plus className="size-4" aria-hidden="true" />
                {t.library.add}
              </ButtonLink>
            )}
          </RimCard>

          <RimCard pad="none" className="overflow-hidden">
            <CourseCover src={course.cover} hue={course.hue} icon={course.categoryIcon} className="aspect-[16/9]" />
            <div className="px-5 pt-4">
              <UploadButton kind="cover" courseId={course.id} />
            </div>
            <dl className="space-y-3 p-5 text-sm">
              <p className="text-base font-semibold text-ink">{d.info}</p>
              {[
                [t.common.category, course.categoryName],
                [t.common.format, course.format === "live" ? t.format.live : t.format.recorded],
                [t.common.level, t.common.levels[course.level]],
                ...(showPrice ? [[t.common.price, course.priceHidden ? "—" : course.price === 0 ? t.common.free : formatCurrency(course.price, locale)]] : []),
                [t.common.instructor, course.instructor.name],
                [t.student.course.duration, fmt(t.common.hours, { n: Math.max(1, Math.round(course.minutes / 60)) })],
                [t.teacher.students.table.enrolled, formatDate(course.createdAt, locale)],
              ].map(([k, val]) => (
                <div key={k} className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-end font-medium text-ink">{val}</dd>
                </div>
              ))}
            </dl>
          </RimCard>
        </div>
      </div>
    </>
  );
}
