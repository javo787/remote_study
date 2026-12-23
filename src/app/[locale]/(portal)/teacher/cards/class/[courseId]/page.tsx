import type { Metadata } from "next";
import { ClassBoardPage } from "@/features/cards/pages/ClassBoardPage";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.progress.classTitle };
}

export default async function TeacherClassBoardPage({ params }: { params: Promise<{ locale: string; courseId: string }> }) {
  const { courseId } = await params;
  return <ClassBoardPage locale={await resolveLocale(params)} area="teacher" courseId={courseId} />;
}
