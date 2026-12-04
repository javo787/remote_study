import { BookOpen, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { Button } from "@/components/ui/Button";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Form";
import { CourseCard } from "@/features/courses/CourseCard";
import { PageBanner } from "@/features/landing/PageBanner";
import { cn } from "@/lib/cn";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listCategories, listPublicCourses } from "@/server/dal/courses.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).catalog.courses.title };
}

export default async function PublicCoursesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const sp = await searchParams;
  const t = getDictionary(locale);
  const categories = await listCategories();
  const category = categories.find((c) => c.id === sp.category)?.id;
  const format = sp.format === "live" || sp.format === "recorded" ? sp.format : undefined;
  const q = sp.q?.trim() || undefined;
  const courses = await listPublicCourses({ category, format, q });
  const base = withLocale(locale, "/courses");
  const href = (cat?: string) => {
    const p = new URLSearchParams();
    if (cat) p.set("category", cat);
    if (format) p.set("format", format);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const pill = (on: boolean) =>
    cn(
      "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition",
      on ? "bg-brand text-[var(--on-primary)] shadow-sm" : "bg-surface text-ink-2 ring-1 ring-line/70 hover:text-brand-ink hover:ring-brand/40",
    );

  return (
    <>
      <PageBanner eyebrow={t.catalog.courses.eyebrow} title={t.catalog.courses.title} subtitle={t.catalog.courses.subtitle} />
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <form method="get" action={base} className="flex flex-col gap-3 sm:flex-row">
          {category && <input type="hidden" name="category" value={category} />}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              name="q"
              defaultValue={q ?? ""}
              placeholder={t.public.hero.searchPlaceholder}
              aria-label={t.common.search}
              className="h-12 w-full rounded-full bg-surface ps-11 pe-4 text-sm text-ink outline-none ring-1 ring-line/70 placeholder:text-muted focus:ring-2 focus:ring-brand"
            />
          </div>
          <div className="sm:w-52">
            <Select name="format" defaultValue={format ?? ""} aria-label={t.common.format} className="!h-12 !rounded-full">
              <option value="">{t.format.allFormats}</option>
              <option value="live">{t.format.live}</option>
              <option value="recorded">{t.format.recorded}</option>
            </Select>
          </div>
          <Button type="submit" size="lg" className="sm:px-8">
            {t.public.hero.search}
          </Button>
        </form>

        <nav aria-label={t.common.category} className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href={href()} className={pill(!category)} aria-current={!category ? "true" : undefined}>
            {t.catalog.courses.all}
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={href(c.id)} className={pill(c.id === category)} aria-current={c.id === category ? "true" : undefined}>
              <CategoryIcon icon={c.icon} className="size-4" />
              {c.name}
            </Link>
          ))}
        </nav>

        {courses.length > 0 ? (
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {courses.map((c) => (
              <li key={c.id} className="flex">
                <CourseCard course={c} locale={locale} href={withLocale(locale, "/auth/register")} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-[28px] bg-surface ring-1 ring-line/60">
            <EmptyState icon={<BookOpen />} title={t.catalog.courses.empty}>
              {t.common.noResults}
            </EmptyState>
          </div>
        )}
      </section>
    </>
  );
}
