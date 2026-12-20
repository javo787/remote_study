import { CircleHelp, FileText, PlayCircle, Radio } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { CourseCover } from "@/components/ui/CourseCover";
import Link from "@/components/ui/Link";
import { Rating } from "@/components/ui/Rating";
import { RimCard } from "@/components/ui/RimCard";
import { EnrollPanel } from "@/features/courses/EnrollPanel";
import { formatCurrency } from "@/lib/date";
import { categoryName, fmt, getDictionary, withLocale, type Dictionary } from "@/lib/i18n";
import { absoluteUrl, courseDescription, courseJsonLd, coverPreview, localeUrl, pageMetadata } from "@/lib/seo";
import { getPublicCourse } from "@/server/dal/courses.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { resolveLocale } from "@/server/locale";

const KIND_ICON = { video: PlayCircle, reading: FileText, quiz: CircleHelp, live: Radio } as const;

/**
 * Served from cache and rebuilt in the background at most once a minute, like the home page. Without this every visit
 * (a search engine's, a shared link's, a student's) waited for a database read and a fresh render, and nothing could be
 * kept by a cache in front of the site. Nothing on the page depends on who is looking: EnrollPanel finds that out in
 * the browser.
 */
export const revalidate = 60;

/** Built on the first request, with real data, and cached from then on (the build has no database). */
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

/** One database read for both the page and its metadata. */
const load = cache(getPublicCourse);

type Params = Promise<{ locale: string; courseId: string }>;
type CourseView = NonNullable<Awaited<ReturnType<typeof load>>>;

/** For a search result and for structured data: the teacher's summary, or a sentence about the course when it says too little. */
function describeCourse(t: Dictionary, course: CourseView, category: string): string {
  const format = course.format === "live" ? t.seo.course.live : t.seo.course.recorded;
  return courseDescription(course.summary, fmt(t.seo.course.description, { title: course.title, category, teacher: course.instructor.name, format }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const course = await load((await params).courseId);
  if (!course) notFound();
  const t = getDictionary(locale);
  const category = categoryName(t, course.categoryId, course.categoryName);
  const cover = coverPreview(course.cover);
  return pageMetadata({
    locale,
    path: `/courses/${course.id}`,
    title: course.title,
    description: describeCourse(t, course, category),
    image: cover ? { url: cover, alt: course.title } : undefined,
  });
}

/** The public page of one course: what a search result or a shared link opens. */
export default async function PublicCoursePage({ params }: { params: Params }) {
  const locale = await resolveLocale(params);
  const course = await load((await params).courseId);
  if (!course) notFound();
  const t = getDictionary(locale);
  const p = t.public.coursePage;
  const category = categoryName(t, course.categoryId, course.categoryName);
  const url = localeUrl(locale, `/courses/${course.id}`);
  const showMoney = await arePaymentsEnabled();
  const price = course.price === 0 ? t.common.free : formatCurrency(course.price, locale);
  const crumbs = [
    { name: t.public.nav.home, href: withLocale(locale, "/") },
    { name: t.public.nav.courses, href: withLocale(locale, "/courses") },
    { name: category, href: `${withLocale(locale, "/courses")}?category=${encodeURIComponent(course.categoryId)}` },
  ];

  return (
    <article className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            courseJsonLd({
              name: course.title,
              description: describeCourse(t, course, category),
              url,
              level: course.level,
              minutes: course.minutes,
              teacher: course.instructor.name,
              price: showMoney ? course.price : undefined,
            }),
            {
              "@type": "BreadcrumbList",
              itemListElement: [...crumbs.map((c) => ({ name: c.name, item: absoluteUrl(c.href) })), { name: course.title, item: url }].map((c, i) => ({
                "@type": "ListItem",
                position: i + 1,
                ...c,
              })),
            },
          ],
        }}
      />

      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {crumbs.map((c) => (
            <li key={c.href} className="flex items-center gap-2">
              <Link href={c.href} className="transition hover:text-brand-ink">
                {c.name}
              </Link>
              <span aria-hidden="true">/</span>
            </li>
          ))}
        </ol>
      </nav>

      <RimCard pad="none" className="mt-4 overflow-hidden">
        <CourseCover src={course.cover} hue={course.hue} icon={course.categoryIcon} className="aspect-[3/1]" />
        <div className="p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{category}</Badge>
            <Badge tone="neutral">{course.format === "live" ? t.format.live : t.format.recorded}</Badge>
            <Badge tone="neutral">{t.common.levels[course.level]}</Badge>
          </div>
          <h1 className="mt-4 text-balance text-3xl font-bold tracking-tight text-ink sm:text-4xl">{course.title}</h1>
          {course.summary && <p className="mt-3 max-w-3xl whitespace-pre-line text-base leading-relaxed text-muted sm:text-lg">{course.summary}</p>}

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
            {course.reviewsCount > 0 && <Rating value={course.rating} count={String(course.reviewsCount)} />}
            <span>{fmt(t.common.lessonsCount, { n: course.lessons })}</span>
            <span>{fmt(t.common.hours, { n: Math.max(1, Math.round(course.minutes / 60)) })}</span>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Avatar src={course.instructor.avatar} name={course.instructor.name} hue={course.instructor.hue} size="md" />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-muted">{p.teacher}</p>
              <p className="font-semibold text-ink">{course.instructor.name}</p>
              {course.instructor.headline && <p className="text-sm text-muted">{course.instructor.headline}</p>}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line/70 pt-5">
            {showMoney && <span className="text-2xl font-bold text-ink">{price}</span>}
            <EnrollPanel courseId={course.id} paid={course.price > 0} paymentsEnabled={showMoney} />
          </div>
        </div>
      </RimCard>

      {course.modules.some((m) => m.lessons.length > 0) && (
        <section className="mt-10">
          <h2 className="text-2xl font-bold tracking-tight text-ink">{p.program}</h2>
          <div className="mt-4 space-y-4">
            {course.modules.map((m) => (
              <RimCard key={m.id}>
                <h3 className="font-semibold text-ink">{m.title}</h3>
                <ul className="mt-3 space-y-2">
                  {m.lessons.map((l) => {
                    const Icon = KIND_ICON[l.kind];
                    return (
                      <li key={l.id} className="flex items-start gap-3 text-sm">
                        <Icon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                        <span className="min-w-0 flex-1 text-ink-2">{l.title}</span>
                        <span className="shrink-0 text-xs text-muted">
                          {t.student.course.kinds[l.kind]} · {fmt(t.common.minutes, { n: l.durationMin })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </RimCard>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
