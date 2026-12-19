import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { TestEditor } from "@/features/tests/TestEditor";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listTestCourseOptions } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.editor.newTitle };
}

export default async function NewTestPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale).tests;
  const courses = await listTestCourseOptions();
  if (!courses.length) redirect(withLocale(locale, "/teacher/tests"));

  return (
    <>
      <PageHeader title={t.editor.newTitle} />
      <TestEditor
        testId={null}
        courses={courses}
        initial={{ courseId: courses[0]!.id, title: "", timeLimitMin: "30", passingPercent: "", retakes: false, maxAttempts: "", questionsPerAttempt: "", shuffleQuestions: true, shuffleOptions: true, showAnswers: "closed", proctored: true, maxViolations: "3", source: "" }}
      />
    </>
  );
}
