import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { CourseBuilder } from "@/features/courses/CourseBuilder";
import { getDictionary } from "@/lib/i18n";
import { listCategories } from "@/server/dal/courses.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.new.title };
}

export default async function NewCoursePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const [categories, showPricing] = await Promise.all([listCategories(), arePaymentsEnabled()]);
  return (
    <>
      <PageHeader title={t.teacher.new.title} subtitle={t.teacher.new.subtitle} />
      <div className="max-w-4xl">
        <CourseBuilder categories={categories.map((c) => ({ id: c.id, name: c.name }))} showPricing={showPricing} />
      </div>
    </>
  );
}
