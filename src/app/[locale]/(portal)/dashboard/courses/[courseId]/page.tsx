import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseDetailView } from "@/features/courses/CourseDetailView";
import { getDictionary } from "@/lib/i18n";
import { getStudentCourse } from "@/server/dal/courses.dal";
import { listMyMaterials } from "@/server/dal/library.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(courseId: string) {
  try {
    return await getStudentCourse(courseId);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; courseId: string }> }): Promise<Metadata> {
  const { courseId } = await params;
  const locale = await resolveLocale(params);
  const detail = await load(courseId).catch(() => null);
  return { title: detail?.course.title ?? getDictionary(locale).nav.items.myCourses };
}

export default async function StudentCoursePage({ params }: { params: Promise<{ locale: string; courseId: string }> }) {
  const { courseId } = await params;
  const locale = await resolveLocale(params);
  const detail = await load(courseId);
  const { materials } = await listMyMaterials({ courseId });
  return <CourseDetailView detail={detail} materials={materials} locale={locale} />;
}
