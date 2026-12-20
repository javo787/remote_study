import { NextLessons } from "@/features/calendar/NextLessons";
import { CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { CalendarView } from "@/features/calendar/CalendarView";
import { NewSessionModal } from "@/features/calendar/TeacherControls";
import { SessionsTable } from "@/features/calendar/TeacherTables";
import { todayKey } from "@/lib/date";
import { pickNextLessons } from "@/lib/next-lessons";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listTeacherCourseOptions, listTeacherSessions } from "@/server/dal/calendar.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.schedule.title };
}

export default async function TeacherSchedulePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const [courses, sessions] = await Promise.all([listTeacherCourseOptions(), listTeacherSessions()]);

  return (
    <>
      <PageHeader title={t.teacher.schedule.title} subtitle={t.teacher.schedule.subtitle} actions={courses.length > 0 ? <NewSessionModal courses={courses} today={todayKey()} /> : undefined} />
      <NextLessons locale={locale} lessons={pickNextLessons(sessions).map((s) => ({ id: s.id, title: s.title, courseTitle: s.courseTitle, startsAt: s.startsAt, meetingUrl: s.meetingUrl }))} />
      <CalendarView locale={locale} basePath={withLocale(locale, "/teacher/schedule")} searchParams={await searchParams} courseHref={(id) => withLocale(locale, `/teacher/courses/${id}`)} sessionHref={(id) => withLocale(locale, `/teacher/schedule/${id}`)} />
      <section className="mt-8">
        <SectionTitle title={t.teacher.schedule.tabs.live} />
        {courses.length === 0 ? <EmptyState icon={<CalendarPlus />} title={t.teacher.courses.empty} /> : <SessionsTable sessions={sessions} locale={locale} />}
      </section>
    </>
  );
}
