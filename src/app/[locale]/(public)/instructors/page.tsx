import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageBanner } from "@/features/landing/PageBanner";
import { instructorCopy } from "@/features/users/instructor-copy";
import { InstructorRow } from "@/features/users/InstructorRow";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { cn } from "@/lib/cn";
import { categoryName, getDictionary, withLocale } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";
import { listCategories } from "@/server/dal/courses.dal";
import { listInstructors } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  // `?category=` only filters this list, so its canonical address is the unfiltered page.
  return pageMetadata({ locale, path: "/instructors", ...getDictionary(locale).seo.instructors });
}

export default async function PublicInstructorsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ category?: string }> }) {
  const locale = await resolveLocale(params);
  const sp = await searchParams;
  const t = getDictionary(locale);
  const categories = await listCategories();
  const category = categories.find((c) => c.id === sp.category)?.id;
  const instructors = await listInstructors({ category });
  const showPrice = await arePaymentsEnabled();
  const base = withLocale(locale, "/instructors");
  const pill = (on: boolean) =>
    cn(
      "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition",
      on ? "bg-brand text-[var(--on-primary)] shadow-sm" : "bg-surface text-ink-2 ring-1 ring-line/70 hover:text-brand-ink hover:ring-brand/40",
    );

  return (
    <>
      <PageBanner eyebrow={t.catalog.instructors.eyebrow} title={t.catalog.instructors.title} subtitle={instructorCopy[locale].subtitle} />
      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <nav aria-label={t.common.category} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href={base} className={pill(!category)} aria-current={!category ? "true" : undefined}>
            {t.catalog.instructors.all}
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={`${base}?category=${c.id}`} className={pill(c.id === category)} aria-current={c.id === category ? "true" : undefined}>
              <CategoryIcon icon={c.icon} className="size-4" />
              {categoryName(t, c.id, c.name)}
            </Link>
          ))}
        </nav>
        <p className="mt-4 text-sm text-muted">{instructorCopy[locale].trust}</p>
        {instructors.length > 0 ? (
          <ul className="mt-8 grid gap-4">
            {instructors.map((i) => (
              <li key={i.id}>
                <InstructorRow teacher={i} locale={locale} showPrice={showPrice} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-[28px] bg-surface ring-1 ring-line/60">
            <EmptyState icon={<Users />} title={t.catalog.instructors.empty} />
          </div>
        )}
      </section>
    </>
  );
}
