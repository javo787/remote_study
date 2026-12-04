import type { Metadata } from "next";
import { StudentCoursesView } from "@/features/courses/StudentCoursesView";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).student.courses.recorded.title };
}

export default async function StudentRecordedCoursesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = await resolveLocale(params);
  return <StudentCoursesView format="recorded" locale={locale} searchParams={await searchParams} />;
}
