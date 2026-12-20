import { SectionTitle } from "@/components/ui/PageHeader";
import { formatDateTime } from "@/lib/date";
import type { Locale } from "@/types";
import { getDictionary } from "@/lib/i18n";
import { NextLessonCard } from "./NextLessonCard";

export interface NextLessonItem {
  id: string;
  title: string;
  courseTitle: string;
  startsAt: string;
  meetingUrl?: string;
}

/**
 * The teacher's way into a lesson: the next three, each one tap from going live.
 * It only draws what it is given — the page already holds the lessons, so this adds no database round trip.
 */
export function NextLessons({ locale, lessons }: { locale: Locale; lessons: readonly NextLessonItem[] }) {
  if (!lessons.length) return null;
  return (
    <section className="mb-8">
      <SectionTitle title={getDictionary(locale).teacher.schedule.liveNext} />
      <div className="grid gap-4 lg:grid-cols-3">
        {lessons.map((s) => (
          <NextLessonCard key={s.id} id={s.id} title={s.title} course={s.courseTitle} when={formatDateTime(s.startsAt, locale)} link={s.meetingUrl} />
        ))}
      </div>
    </section>
  );
}
