import { FileCheck2 } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { MyChecks } from "@/features/check/MyChecks";
import { JoinCourseButton, JoinCourseCard } from "@/features/tests/StudentControls";
import { STATUS_TONES } from "@/features/tests/views";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { hasCourse, listMyTests } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.title };
}

export default async function MyTestsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const t = getDictionary(locale).tests;
  const afterLesson = getDictionary(locale).check.badge;
  const [tests, enrolled] = await Promise.all([listMyTests(), hasCourse()]);

  return (
    <>
      <PageHeader title={t.title} subtitle={t.studentSubtitle} actions={enrolled ? <JoinCourseButton /> : undefined} />
      <JoinCourseCard enrolled={enrolled} />
      {enrolled && <MyChecks locale={locale} />}
      {!enrolled ? null : tests.length === 0 ? (
        <RimCard>
          <EmptyState icon={<FileCheck2 />} title={t.empty} />
        </RimCard>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tests.map((test) => (
            <RimCard as="li" key={test.id} className="flex flex-col gap-3">
              <div>
                {test.check && <Badge tone="brand" className="mb-1.5">{afterLesson}</Badge>}
                <h2 className="font-semibold text-ink">{test.title}</h2>
                <p className="text-[13px] text-muted">{test.courseTitle}</p>
              </div>
              <p className="text-[13px] text-ink-2">
                {fmt(t.student.questions, { n: test.questions })} · {fmt(t.student.minutes, { n: test.timeLimitMin })}
              </p>
              <div className="mt-auto flex items-center justify-between gap-3">
                {test.state === "open" ? (
                  <Badge tone="info" dot>{t.status.published}</Badge>
                ) : test.pending ? (
                  <Badge tone="warn">{t.results.waiting}</Badge>
                ) : test.mastered ? (
                  <Badge tone="ok" dot>
                    {t.results.mastered}
                    {test.percent !== null && ` · ${test.percent}%`}
                  </Badge>
                ) : (
                  <Badge tone={STATUS_TONES[test.state]} dot>
                    {t.results[test.state]}
                    {test.percent !== null && ` · ${test.percent}%`}
                  </Badge>
                )}
                <ButtonLink size="sm" variant={test.state === "open" || test.state === "inProgress" || test.canRetake ? "solid" : "outline"} href={withLocale(locale, `/dashboard/tests/${test.id}`)}>
                  {test.state === "open" ? t.student.start : test.state === "inProgress" ? t.student.resume : test.canRetake ? t.student.retake : t.student.view}
                </ButtonLink>
              </div>
            </RimCard>
          ))}
        </ul>
      )}
    </>
  );
}
