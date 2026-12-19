import { ArrowLeft, Award, BookOpen, CircleHelp, FileText, Play, PlayCircle, Radio, CircleCheck, Clock } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CourseCover } from "@/components/ui/CourseCover";
import { ProgressBar, ProgressRing } from "@/components/ui/Progress";
import { Rating } from "@/components/ui/Rating";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { cn } from "@/lib/cn";
import { CompleteLessonButton } from "./CompleteLessonButton";
import { MaterialGrid } from "@/features/library/MaterialCard";
import { LessonPlayer } from "./LessonPlayer";
import { formatDateTime, formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { LessonView, StudentCourseDetail } from "@/server/dal/courses.dal";
import type { MaterialDto } from "@/server/dal/library.dal";
import type { Locale } from "@/types";

const KIND_ICON = { video: PlayCircle, reading: FileText, quiz: CircleHelp, live: Radio } as const;

function LessonRow({ lesson, locale }: { lesson: LessonView; locale: Locale }) {
  const t = getDictionary(locale);
  const Icon = KIND_ICON[lesson.kind];
  return (
    <li
      aria-current={lesson.current ? "step" : undefined}
      className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm", lesson.current && "bg-brand-dim ring-1 ring-brand/30")}
    >
      <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full", lesson.done ? "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]" : "bg-raised text-muted")}>
        {lesson.done ? <CircleCheck className="size-4" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-medium", lesson.done ? "text-muted" : "text-ink")}>{lesson.title}</p>
        <p className="text-xs text-muted">
          {t.student.course.kinds[lesson.kind]} · {fmt(t.common.minutes, { n: lesson.durationMin })}
        </p>
      </div>
      {lesson.done && <span className="sr-only">{t.student.course.complete}</span>}
      {lesson.preview && !lesson.done && <Badge tone="info">{t.student.course.preview}</Badge>}
      {lesson.current && <Badge tone="brand">{t.student.course.nextLesson}</Badge>}
    </li>
  );
}

/** Course page for an enrolled student: player placeholder, curriculum, materials, sidebar with progress / sessions / certificate. */
export function CourseDetailView({ detail, materials, locale }: { detail: StudentCourseDetail; materials: MaterialDto[]; locale: Locale }) {
  const t = getDictionary(locale);
  const c = t.student.course;
  const { course } = detail;
  const done = detail.progress >= 100;
  const now = Date.now();

  return (
    <>
      <Link href={withLocale(locale, `/dashboard/courses/${course.format}`)} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {c.back}
      </Link>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <RimCard pad="none" className="overflow-hidden">
            {detail.nextLesson?.youtubeId ? (
              <LessonPlayer id={detail.nextLesson.youtubeId} title={detail.nextLesson.title} />
            ) : (
              <CourseCover src={course.cover} hue={course.hue} icon={course.categoryIcon} className="aspect-video">
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/25 text-center text-white">
                  <span className="inline-flex size-16 items-center justify-center rounded-full bg-white/90 text-brand shadow-lg">
                    <Play className="size-7 translate-x-0.5 fill-current rtl:-translate-x-0.5 rtl:-scale-x-100" aria-hidden="true" />
                  </span>
                  <p className="px-6 text-sm font-medium">{detail.nextLesson ? detail.nextLesson.title : c.videoPlaceholder}</p>
                  <p className="text-xs text-white/80">{c.videoPlaceholder}</p>
                </div>
              </CourseCover>
            )}
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">{course.categoryName}</Badge>
                <Badge tone="neutral">{course.format === "live" ? t.format.live : t.format.recorded}</Badge>
                <Badge tone="neutral">{t.common.levels[course.level]}</Badge>
              </div>
              <h1 className="mt-3 text-balance text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{course.title}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
                <span className="inline-flex items-center gap-2">
                  <Avatar src={course.instructor.avatar} name={course.instructor.name} hue={course.instructor.hue} size="sm" />
                  {course.instructor.name}
                </span>
                <Rating value={course.rating} count={String(course.reviewsCount)} />
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="size-4" aria-hidden="true" />
                  {fmt(t.common.lessonsCount, { n: detail.totalLessons })}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" aria-hidden="true" />
                  {c.duration}: {fmt(t.common.hours, { n: Math.max(1, Math.round(course.minutes / 60)) })}
                </span>
              </div>
            </div>
          </RimCard>

          <RimCard>
            <SectionTitle title={c.lessonsTab} subtitle={fmt(t.student.courses.table.lessonsOf, { done: detail.lessonsDone, total: detail.totalLessons })} />
            <div className="space-y-3">
              {detail.modules.map((m, i) => (
                <details key={m.id} open={i === 0 || m.lessons.some((l) => l.current)} className="group rounded-2xl ring-1 ring-line/70 open:bg-raised/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                    <span className="font-semibold text-ink">{m.title}</span>
                    <span className="shrink-0 text-xs text-muted">{fmt(c.moduleLessons, { n: m.lessons.length, min: m.minutes })}</span>
                  </summary>
                  <ul className="space-y-1 px-2 pb-2">
                    {m.lessons.map((l) => (
                      <LessonRow key={l.id} lesson={l} locale={locale} />
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </RimCard>

          {/* The target of the "new in the library" notification. */}
          <section id="materials" className="scroll-mt-24">
            <SectionTitle title={t.library.courseMaterials} subtitle={materials.length ? t.library.courseMaterialsHint : undefined} />
            {materials.length ? (
              <MaterialGrid materials={materials} hue={course.hue} t={t} locale={locale} />
            ) : (
              <RimCard pad="sm">
                <p className="text-sm text-muted">{t.library.emptyStudent}</p>
              </RimCard>
            )}
          </section>

          <RimCard>
            <SectionTitle title={c.about} />
            <p className="max-w-3xl leading-relaxed text-ink-2">{detail.summary}</p>
          </RimCard>
        </div>

        <aside className="space-y-6">
          <RimCard>
            <SectionTitle title={c.yourProgress} />
            <div className="flex items-center gap-5">
              <ProgressRing value={detail.progress} size={96} stroke={10}>
                <span className="text-xl font-bold text-ink tabular-nums">{detail.progress}%</span>
              </ProgressRing>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-ink">{fmt(t.student.courses.table.lessonsOf, { done: detail.lessonsDone, total: detail.totalLessons })}</p>
                <ProgressBar value={detail.progress} className="mt-2" label={c.yourProgress} />
              </div>
            </div>
            {detail.nextLesson && !done && (
              <div className="mt-5 rounded-2xl bg-raised p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{c.nextLesson}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{detail.nextLesson.title}</p>
                <CompleteLessonButton courseId={course.id} lessonId={detail.nextLesson.id} waitMin={detail.nextLessonWaitMin} className="mt-3 w-full" />
              </div>
            )}
            <p className="mt-4 text-xs text-muted">{formatDate(detail.enrolledAt, locale)}</p>
          </RimCard>

          {course.format === "live" && (
            <RimCard>
              <SectionTitle title={c.upcoming} />
              {detail.sessions.length > 0 ? (
                <ul className="space-y-3">
                  {detail.sessions.map((s) => {
                    const soon = new Date(s.startsAt).getTime() - now <= 15 * 60_000;
                    return (
                      <li key={s.id} className="rounded-2xl bg-raised p-3.5">
                        <p className="text-sm font-semibold text-ink">{s.title}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {formatDateTime(s.startsAt, locale)} · {fmt(t.common.minutes, { n: s.durationMin })}
                        </p>
                        <Button size="sm" variant={soon ? "solid" : "outline"} disabled={!soon} className="mt-3">
                          <Radio className="size-3.5" aria-hidden="true" />
                          {c.join}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">{c.noUpcoming}</p>
              )}
            </RimCard>
          )}

          {detail.attendance.recent.length > 0 && (
            <RimCard>
              <SectionTitle title={c.attendance.title} />
              <p className="flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums text-ink">{detail.attendance.rate}%</span>
                <span className="text-sm text-muted">{fmt(c.attendance.of, { present: detail.attendance.present, marked: detail.attendance.marked })}</span>
              </p>
              <ul className="mt-4 space-y-2.5">
                {detail.attendance.recent.map((r) => (
                  <li key={r.sessionId} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{r.title}</span>
                      <span className="text-xs text-muted">{formatDateTime(r.startsAt, locale)}</span>
                    </span>
                    <Badge tone={{ present: "ok", late: "warn", excused: "info", absent: "bad" }[r.status] as Tone} dot>
                      {c.attendance[r.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            </RimCard>
          )}

          <RimCard>
            <div className="flex items-start gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand">
                <Award className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-ink">{c.certificate}</p>
                <p className="mt-0.5 text-sm text-muted">{c.certificateNote}</p>
              </div>
            </div>
            {detail.certificateId && (
              <ButtonLink href={withLocale(locale, `/dashboard/certificates?id=${detail.certificateId}`)} variant="soft" className="mt-4 w-full">
                {t.certificates.title}
              </ButtonLink>
            )}
          </RimCard>
        </aside>
      </div>
    </>
  );
}
