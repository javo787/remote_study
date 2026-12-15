import { BookOpen } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { categoryName, getDictionary, withLocale } from "@/lib/i18n";
import { CourseCard } from "@/features/courses/CourseCard";
import { listCategories, listPublicCourses } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";
import { CareerTabs } from "./CareerTabs";

/**
 * "Launch a new career". The cards of every category are rendered here, on the server, so the landing page
 * does not depend on the query string and can be cached; `CareerTabs` only switches between them.
 */
export async function CareerSection({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const categories = await listCategories();
  const lists = await Promise.all(categories.map((c) => listPublicCourses({ category: c.id, limit: 4 })));

  const tabs = categories.map((c, i) => ({
    id: c.id,
    name: categoryName(t, c.id, c.name),
    icon: c.icon,
    panel:
      lists[i].length > 0 ? (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {lists[i].map((course) => (
            <li key={course.id} className="flex">
              <CourseCard course={course} locale={locale} href={withLocale(locale, `/courses/${course.id}`)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-[28px] bg-surface ring-1 ring-line/60">
          <EmptyState icon={<BookOpen />} title={t.catalog.courses.empty} />
        </div>
      ),
  }));

  return (
    <section id="career" className="scroll-mt-24 bg-[var(--cream-2)] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="max-w-2xl text-balance text-3xl font-bold leading-tight tracking-tight text-ink sm:text-5xl">
          {t.public.career.title} <span className="text-brand">{t.public.career.highlight}</span>
        </h2>
        <p className="mt-4 text-base text-muted sm:text-lg">{t.public.career.subtitle}</p>

        <CareerTabs tabs={tabs} label={t.catalog.courses.eyebrow} allHref={withLocale(locale, "/courses")} viewAll={t.common.viewAll} homeHref={withLocale(locale, "/")} />
      </div>
    </section>
  );
}
