import { ArrowRight } from "lucide-react";
import Link from "@/components/ui/Link";
import { ButtonLink } from "@/components/ui/Button";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";
import { getDictionary, withLocale } from "@/lib/i18n";
import { CourseCard } from "@/features/courses/CourseCard";
import { listCategories, listPublicCourses } from "@/server/dal/courses.dal";
import { BookOpen } from "lucide-react";
import type { Locale } from "@/types";

/** "Launch a new career" — category tabs are plain links (?category=…) so the section stays server-rendered. */
export async function CareerSection({ locale, categoryId }: { locale: Locale; categoryId?: string }) {
  const t = getDictionary(locale);
  const categories = await listCategories();
  const active = categories.find((c) => c.id === categoryId) ?? categories[0];
  const courses = active ? await listPublicCourses({ category: active.id, limit: 4 }) : [];
  const register = withLocale(locale, "/auth/register");

  return (
    <section id="career" className="scroll-mt-24 bg-[var(--cream-2)] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="max-w-2xl text-balance text-3xl font-bold leading-tight tracking-tight text-ink sm:text-5xl">
          {t.public.career.title} <span className="text-brand">{t.public.career.highlight}</span>
        </h2>
        <p className="mt-4 text-base text-muted sm:text-lg">{t.public.career.subtitle}</p>

        <nav aria-label={t.catalog.courses.eyebrow} className="no-scrollbar -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
          {categories.map((c) => {
            const on = c.id === active?.id;
            return (
              <Link
                key={c.id}
                href={`${withLocale(locale, "/")}?category=${c.id}#career`}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition",
                  on ? "bg-brand text-[var(--on-primary)] shadow-sm" : "bg-surface text-ink-2 ring-1 ring-line/70 hover:text-brand-ink hover:ring-brand/40",
                )}
              >
                <CategoryIcon icon={c.icon} className="size-4" />
                {c.name}
              </Link>
            );
          })}
        </nav>

        {courses.length > 0 ? (
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {courses.map((course) => (
              <li key={course.id} className="flex">
                <CourseCard course={course} locale={locale} href={register} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-[28px] bg-surface ring-1 ring-line/60">
            <EmptyState icon={<BookOpen />} title={t.catalog.courses.empty} />
          </div>
        )}

        <div className="mt-10 flex justify-center">
          <ButtonLink href={`${withLocale(locale, "/courses")}${active ? `?category=${active.id}` : ""}`} variant="outline" size="lg">
            {t.common.viewAll}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
