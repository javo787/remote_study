import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { MessagesView } from "@/features/messages/MessagesView";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).student.messages.title };
}

export default async function StudentMessagesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return (
    <>
      <PageHeader title={t.student.messages.title} subtitle={t.student.messages.subtitle} />
      <MessagesView locale={locale} basePath={withLocale(locale, "/dashboard/messages")} searchParams={await searchParams} courseHref={(id) => withLocale(locale, `/dashboard/courses/${id}`)} />
    </>
  );
}
