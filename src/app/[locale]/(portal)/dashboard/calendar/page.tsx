import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { CalendarView } from "@/features/calendar/CalendarView";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).calendar.title };
}

export default async function StudentCalendarPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return (
    <>
      <PageHeader title={t.calendar.title} subtitle={t.calendar.subtitle} />
      <CalendarView locale={locale} basePath={withLocale(locale, "/dashboard/calendar")} searchParams={await searchParams} courseHref={(id) => withLocale(locale, `/dashboard/courses/${id}`)} />
    </>
  );
}
