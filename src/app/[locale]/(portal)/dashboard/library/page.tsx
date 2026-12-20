import type { Metadata } from "next";
import { LibraryView } from "@/features/library/LibraryView";
import type { SearchParams } from "@/features/library/params";
import { getDictionary, withLocale } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).library.title };
}

export default async function StudentLibraryPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> }) {
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const l = getDictionary(locale).library;
  return (
    <LibraryView
      locale={locale}
      action={withLocale(locale, "/dashboard/library")}
      params={await searchParams}
      subtitle={l.studentSubtitle}
      emptyText={l.emptyStudent}
      noCourses={{ text: l.emptyNoCourses, href: withLocale(locale, "/courses"), label: l.browseCourses }}
    />
  );
}
