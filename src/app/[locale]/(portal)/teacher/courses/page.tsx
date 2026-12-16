import type { Metadata } from "next";
import { ManagedCoursesView } from "@/features/courses/ManagedCoursesView";
import { getDictionary, withLocale } from "@/lib/i18n";
import { getCurrentUser } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.courses.title };
}

export default async function TeacherCoursesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const user = await getCurrentUser();
  return (
    <ManagedCoursesView
      locale={locale}
      basePath={withLocale(locale, "/teacher/courses")}
      courseBaseHref={withLocale(locale, "/teacher/courses")}
      searchParams={await searchParams}
      showInstructor={user?.role === "senior"}
    />
  );
}
