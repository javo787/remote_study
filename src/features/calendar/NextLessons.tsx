import { SectionTitle } from "@/components/ui/PageHeader";
import { formatDateTime } from "@/lib/date";
import type { Locale } from "@/types";
import { getDictionary } from "@/lib/i18n";
import { listTeacherSessions } from "@/server/dal/calendar.dal";
import { NextLessonCard } from "./NextLessonCard";

/** The teacher's way into a lesson: the next three, each one tap from going live. */
export async function NextLessons({ locale }: { locale: Locale }) {
  const now = Date.now();
  const next = (await listTeacherSessions())
    .filter((s) => s.status !== "cancelled" && Date.parse(s.startsAt) + (s.durationMin + 60) * 60_000 >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 3);
  if (!next.length) return null;
  return (
    <section className="mb-8">
      <SectionTitle title={getDictionary(locale).teacher.schedule.liveNext} />
      <div className="grid gap-4 lg:grid-cols-3">
        {next.map((s) => (
          <NextLessonCard key={s.id} id={s.id} title={s.title} course={s.courseTitle} when={formatDateTime(s.startsAt, locale)} link={s.meetingUrl} />
        ))}
      </div>
    </section>
  );
}
