import { CheckProgress } from "@/features/check/CheckProgress";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { RosterTable } from "@/features/courses/RosterTable";
import { MentorsCard } from "@/features/mentor/MentorsCard";
import { JoinCodeCard } from "@/features/tests/TeacherControls";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listCourseMentors } from "@/server/dal/broadcast.dal";
import { getManagedCourse, listCourseRoster } from "@/server/dal/courses.dal";
import { getJoinCode } from "@/server/dal/tests.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(courseId: string) {
  try {
    const [course, roster, code, mentors] = await Promise.all([getManagedCourse(courseId), listCourseRoster(courseId), getJoinCode(courseId), listCourseMentors(courseId)]);
    return { course, roster, code, mentors };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.students.courseTitle };
}

export default async function CourseStudentsPage({ params }: { params: Promise<{ locale: string; courseId: string }> }) {
  const { courseId } = await params;
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const { course, roster, code, mentors } = await load(courseId);
  return (
    <>
      <Link href={withLocale(locale, `/teacher/courses/${course.id}`)} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {course.title}
      </Link>
      <PageHeader title={t.teacher.students.courseTitle} subtitle={course.title} />
      <JoinCodeCard courseId={course.id} code={code} />
      <MentorsCard courseId={course.id} mentors={mentors} />
      <RosterTable rows={roster} locale={locale} showCourse={false} />
      <CheckProgress courseId={course.id} locale={locale} />
    </>
  );
}
