import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { GradeForm, RetakeButton } from "@/features/tests/TeacherControls";
import { AnswerList, orNotFound, ResultBadge, STATUS_TONES, TopicList } from "@/features/tests/views";
import { formatDateTime, formatTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getAttemptForTeacher } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.results.answers };
}

export default async function AttemptPage({ params }: { params: Promise<{ locale: string; testId: string; attemptId: string }> }) {
  const { testId, attemptId } = await params;
  const locale = await resolveLocale(params);
  const t = getDictionary(locale).tests;
  const r = t.results;
  const a = await orNotFound(getAttemptForTeacher(testId, attemptId));
  const done = a.state === "finished" || a.state === "stopped";

  return (
    <>
      <Link href={withLocale(locale, `/teacher/tests/${testId}`)} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {a.testTitle}
      </Link>
      <PageHeader
        title={a.student.name}
        subtitle={[a.student.email, formatDateTime(a.startedAt, locale)].filter(Boolean).join(" · ")}
        actions={
          <>
            <Badge tone={STATUS_TONES[a.state]} dot>{r[a.state]}</Badge>
            {done && <Badge>{a.score}/{a.total}</Badge>}
            {done && <ResultBadge t={r} percent={a.percent} passed={a.passed} pending={a.pending} />}
            <RetakeButton testId={testId} attemptId={attemptId} />
          </>
        }
      />
      {a.siblings.length > 1 && (
        <nav aria-label={r.attempts} className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-muted">{r.attempts}:</span>
          {a.siblings.map((x) => {
            const label = `${fmt(r.attemptNo, { n: x.no })}${x.percent !== null ? ` · ${x.percent}%` : ""}`;
            return x.id === attemptId ? (
              <Badge key={x.id} tone="brand">{label}</Badge>
            ) : (
              <ButtonLink key={x.id} size="sm" variant="outline" href={withLocale(locale, `/teacher/tests/${testId}/attempts/${x.id}`)}>{label}</ButtonLink>
            );
          })}
        </nav>
      )}
      {a.topics.length > 0 && <TopicList t={r} title={t.student.topicsTitle} stats={a.topics} />}
      {a.violations.length > 0 && (
        <RimCard className="mb-4">
          <h2 className="text-sm font-semibold text-ink">{r.violationLog}</h2>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {a.violations.map((v, i) => (
              <li key={i}>
                <span className="tabular-nums text-muted">{formatTime(v.at, locale)}</span> — {t.guard[v.reason as keyof typeof t.guard] ?? v.reason}
              </li>
            ))}
          </ul>
        </RimCard>
      )}
      <AnswerList
        t={r}
        questions={a.questions}
        grading={done ? (q) => <GradeForm testId={testId} attemptId={attemptId} questionId={q.id} points={q.points} comment={q.comment} /> : undefined}
      />
    </>
  );
}
