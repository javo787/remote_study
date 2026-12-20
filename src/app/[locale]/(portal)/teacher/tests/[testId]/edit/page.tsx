import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { TestEditor } from "@/features/tests/TestEditor";
import { orNotFound } from "@/features/tests/views";
import { getDictionary } from "@/lib/i18n";
import { getTestForEdit, listTestCourseOptions } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.editor.editTitle };
}

export default async function EditTestPage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { testId } = await params;
  const locale = await resolveLocale(params);
  const t = getDictionary(locale).tests;
  const [test, courses] = await Promise.all([orNotFound(getTestForEdit(testId)), listTestCourseOptions()]);
  const i = test.input;

  return (
    <>
      <PageHeader title={t.editor.editTitle} subtitle={i.title} />
      <TestEditor
        testId={test.id}
        courses={courses}
        locked={test.locked}
        initial={{ ...i, timeLimitMin: String(i.timeLimitMin), passingPercent: String(i.passingPercent ?? ""), retakes: !!i.retakes, maxAttempts: String(i.maxAttempts ?? ""), questionsPerAttempt: String(i.questionsPerAttempt ?? ""), maxViolations: String(i.maxViolations) }}
      />
    </>
  );
}
