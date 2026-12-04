import type { Metadata } from "next";
import { ManagedCoursesView } from "@/features/courses/ManagedCoursesView";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.courses.title };
}

export default async function AdminCoursesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  return <ManagedCoursesView admin locale={locale} basePath={withLocale(locale, "/admin/courses")} courseBaseHref={withLocale(locale, "/teacher/courses")} searchParams={await searchParams} />;
}
