import { BookOpen, Clock, Radio, Video } from "lucide-react";
import Link from "@/components/ui/Link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { CourseCover } from "@/components/ui/CourseCover";
import { ProgressBar } from "@/components/ui/Progress";
import { Rating } from "@/components/ui/Rating";
import { RimCard } from "@/components/ui/RimCard";
import { formatCurrency } from "@/lib/date";
import { categoryName, fmt, getDictionary } from "@/lib/i18n";
import type { CourseDto } from "@/server/dal/dto";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import type { Locale } from "@/types";

/**
 * One course tile used by the catalog, the student "my courses" grid and saved courses.
 * `progress` switches the footer from price to a progress bar; `saveSlot` is a client button
 * rendered on top of the cover (kept outside the link so it stays a valid interactive element).
 */
export async function CourseCard({
  course,
  locale,
  href,
  progress,
  saveSlot,
  footer,
}: {
  course: CourseDto;
  locale: Locale;
  href: string;
  progress?: number;
  saveSlot?: ReactNode;
  footer?: ReactNode;
}) {
  const t = getDictionary(locale);
  const live = course.format === "live";
  const price = course.price === 0 ? t.common.free : formatCurrency(course.price, locale);
  const showPrice = await arePaymentsEnabled();

  return (
    <RimCard as="article" pad="none" interactive className="group relative flex flex-col overflow-hidden">
      <CourseCover src={course.cover} thumb hue={course.hue} icon={course.categoryIcon} className="aspect-[16/9]">
        <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
          <Badge tone={live ? "brand" : "neutral"} className="bg-white/90 !text-[#1f2937] backdrop-blur">
            {live ? <Radio className="size-3" aria-hidden="true" /> : <Video className="size-3" aria-hidden="true" />}
            {live ? t.format.live : t.format.recorded}
          </Badge>
          {course.badge && (
            <Badge tone="warn" className="bg-[#ffb02e] !text-[#4a2b00]">
              {t.public.badges[course.badge]}
            </Badge>
          )}
        </div>
      </CourseCover>
      {saveSlot && <div className="absolute end-3 top-3 z-10">{saveSlot}</div>}

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">{categoryName(t, course.categoryId, course.categoryName)}</p>
        <h3 className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
          <Link href={href} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            <span className="group-hover:text-brand-ink group-focus-within:text-brand-ink">{course.title}</span>
          </Link>
        </h3>
        <div className="mt-3 flex items-center gap-2 text-[13px] text-muted">
          <Avatar src={course.instructor.avatar} name={course.instructor.name} hue={course.instructor.hue} size="xs" />
          <span className="truncate">{course.instructor.name}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <Rating value={course.rating} count={String(course.reviewsCount)} />
          <span className="inline-flex items-center gap-1">
            <BookOpen className="size-3.5" aria-hidden="true" />
            {fmt(t.common.lessonsCount, { n: course.lessons })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {fmt(t.common.hours, { n: Math.max(1, Math.round(course.minutes / 60)) })}
          </span>
        </div>

        <div className="mt-auto pt-4">
          {footer ??
            (progress !== undefined ? (
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-muted">{t.student.courses.table.progress}</span>
                  <span className="font-semibold text-ink tabular-nums">{progress}%</span>
                </div>
                <ProgressBar value={progress} label={t.student.courses.table.progress} />
              </div>
            ) : (
              showPrice ? (
                <div className="flex items-end justify-between border-t border-line/70 pt-3">
                  <span className="text-lg font-bold text-ink">{price}</span>
                  {course.compareAtPrice ? <span className="text-sm text-muted line-through">{formatCurrency(course.compareAtPrice, locale)}</span> : null}
                </div>
              ) : null
            ))}
        </div>
      </div>
    </RimCard>
  );
}
