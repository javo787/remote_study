import type { Metadata } from "next";
import { LibraryView } from "@/features/library/LibraryView";
import type { SearchParams } from "@/features/library/params";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).library.title };
}

export default async function MentorLibraryPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> }) {
  const locale = await resolveLocale(params);
  const l = getDictionary(locale).library;
  return (
    <LibraryView
      locale={locale}
      action={withLocale(locale, "/mentor/library")}
      params={await searchParams}
      subtitle={l.mentorSubtitle}
      emptyText={l.emptyMentor}
    />
  );
}
