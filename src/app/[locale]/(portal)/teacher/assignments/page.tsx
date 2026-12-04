import { ClipboardCheck, ClipboardList, Hourglass, Star } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { NewAssignmentModal } from "@/features/calendar/TeacherControls";
import { AssignmentsTable } from "@/features/calendar/TeacherTables";
import { addDays, dayKey, todayKey } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { listTeacherAssignments, listTeacherCourseOptions } from "@/server/dal/calendar.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.assignments.title };
}

export default async function TeacherAssignmentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const [courses, assignments] = await Promise.all([listTeacherCourseOptions(), listTeacherAssignments()]);

  const today = todayKey();
  const weekEnd = addDays(today, 7);
  const open = assignments.filter((a) => a.status === "open");
  const dueSoon = open.filter((a) => {
    const k = dayKey(new Date(a.dueAt));
    return k >= today && k <= weekEnd;
  });
  const toGrade = assignments.reduce((n, a) => n + (a.submissions - a.graded), 0);
  const scored = assignments.filter((a) => a.graded > 0);
  const avg = scored.length ? Math.round(scored.reduce((n, a) => n + (a.maxScore ? (a.avgScore / a.maxScore) * 100 : 0), 0) / scored.length) : null;

  return (
    <>
      <PageHeader title={t.teacher.assignments.title} subtitle={t.teacher.assignments.subtitle} actions={courses.length > 0 ? <NewAssignmentModal courses={courses} today={today} /> : undefined} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={t.teacher.assignments.kpi.open} value={open.length} icon={<ClipboardList />} />
        <KpiStatCard label={t.teacher.assignments.kpi.dueSoon} value={dueSoon.length} icon={<Hourglass />} />
        <KpiStatCard label={t.teacher.assignments.kpi.toGrade} value={toGrade} icon={<ClipboardCheck />} />
        <KpiStatCard label={t.teacher.assignments.kpi.avgScore} value={avg === null ? "–" : `${avg}%`} icon={<Star />} />
      </div>
      <AssignmentsTable assignments={assignments} locale={locale} />
    </>
  );
}
