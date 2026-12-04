import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { CourseCard } from "@/features/courses/CourseCard";
import { SaveButton } from "@/features/courses/SaveButton";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listSavedCourses } from "@/server/dal/courses.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).student.saved.title };
}

export default async function SavedCoursesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const courses = await listSavedCourses();
  return (
    <>
      <PageHeader title={t.student.saved.title} subtitle={t.student.saved.subtitle} />
      {courses.length > 0 ? (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {courses.map((c) => (
            <li key={c.id} className="flex">
              <CourseCard course={c} locale={locale} href={`${withLocale(locale, "/courses")}?q=${encodeURIComponent(c.title)}`} saveSlot={<SaveButton courseId={c.id} initialSaved />} />
            </li>
          ))}
        </ul>
      ) : (
        <RimCard pad="none">
          <EmptyState icon={<Bookmark />} title={t.student.saved.empty} action={<ButtonLink href={withLocale(locale, "/courses")}>{t.student.courses.browse}</ButtonLink>} />
        </RimCard>
      )}
    </>
  );
}
