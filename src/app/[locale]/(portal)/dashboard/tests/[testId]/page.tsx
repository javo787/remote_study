import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { Alert } from "@/components/ui/Alert";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ExamRunner } from "@/features/tests/ExamRunner";
import { StartButton } from "@/features/tests/StudentControls";
import { AnswerList, orNotFound, ResultBadge, TopicList } from "@/features/tests/views";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { getMyTest } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.title };
}

export default async function TakeTestPage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { testId } = await params;
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const t = getDictionary(locale).tests;
  const s = t.student;
  const { info, student, attempt } = await orNotFound(getMyTest(testId));

  if (attempt?.state === "inProgress") {
    return <ExamRunner attemptId={attempt.id} title={info.title} watermark={`${student.name} · ${student.id.slice(-6)}`} />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={withLocale(locale, "/dashboard/tests")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {s.back}
      </Link>
      <PageHeader title={info.title} subtitle={info.courseTitle} />

      {!attempt ? (
        <RimCard className="space-y-5">
          <p className="text-sm text-ink-2">
            {[fmt(s.questions, { n: info.questions }), fmt(s.minutes, { n: info.timeLimitMin }), info.passingPercent ? fmt(s.passMark, { n: info.passingPercent }) : null].filter(Boolean).join(" · ")}
          </p>
          <div>
            <h2 className="text-sm font-semibold text-ink">{s.rules}</h2>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink-2">
              <li>{info.retakes && info.passingPercent ? (info.maxAttempts ? fmt(s.ruleRetakeMax, { n: info.passingPercent, max: info.maxAttempts }) : fmt(s.ruleRetake, { n: info.passingPercent })) : s.ruleOnce}</li>
              <li>{s.ruleTimer}</li>
              {info.proctored && <li>{fmt(s.ruleProctor, { n: info.maxViolations })}</li>}
            </ul>
          </div>
          <StartButton testId={info.id} />
        </RimCard>
      ) : (
        <>
          <RimCard className="mb-6 flex flex-col items-center gap-3 text-center">
            {attempt.attemptsUsed > 1 && <p className="text-xs font-semibold uppercase tracking-wide text-muted">{fmt(s.attemptNo, { n: attempt.no })}</p>}
            <p className="text-3xl font-bold tabular-nums text-ink">{fmt(s.yourScore, { score: attempt.score, total: attempt.total })}</p>
            <ResultBadge t={t.results} percent={attempt.percent} passed={attempt.passed} pending={attempt.pending} />
            {attempt.bestPercent !== null && attempt.bestPercent !== attempt.percent && <p className="text-sm text-ink-2">{fmt(s.bestResult, { n: attempt.bestPercent })}</p>}
            {attempt.pending && <p className="text-sm text-muted">{s.pendingNote}</p>}
            {attempt.state === "stopped" && <Alert tone="bad">{s.stoppedNote}</Alert>}
            {attempt.mastered && <Alert tone="ok">{s.masteredNote}</Alert>}
            {attempt.canRetake && (
              <div className="w-full space-y-3 pt-1">
                <p className="text-sm text-ink-2">
                  {fmt(s.retakeNote, { n: info.passingPercent ?? 0 })}
                  {info.maxAttempts ? ` ${fmt(s.attemptsLeft, { n: Math.max(info.maxAttempts - attempt.attemptsUsed, 0) })}` : ""}
                </p>
                <StartButton testId={info.id} label={s.retake} />
              </div>
            )}
          </RimCard>
          {attempt.topics.length > 0 && <TopicList t={t.results} title={s.topicsTitle} stats={attempt.topics} />}
          {attempt.review && (
            <>
              <h2 className="mb-3 text-base font-semibold text-ink">{s.reviewTitle}</h2>
              <AnswerList t={t.results} questions={attempt.review} />
            </>
          )}
        </>
      )}
    </div>
  );
}
