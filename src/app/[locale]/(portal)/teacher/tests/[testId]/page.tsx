import { ArrowLeft, Pencil } from "lucide-react";
import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { PracticePanel } from "@/features/tests/PracticePanel";
import { TestActions } from "@/features/tests/TeacherControls";
import { orNotFound, ResultBadge, STATUS_TONES, TopicList } from "@/features/tests/views";
import { PRACTICE, weakTopics } from "@/lib/exam/practice";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getTestResults } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.title };
}

const minutes = (seconds?: number) => (seconds === undefined ? "–" : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);

export default async function TestResultsPage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { testId } = await params;
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const t = dict.tests;
  const r = t.results;
  const { test, rows, hardest, topics } = await orNotFound(getTestResults(testId));
  // Practice for the weak topics needs the AI key: without it the panel is not offered at all, not offered and then refused.
  const weak = process.env.GEMINI_API_KEY ? weakTopics(topics, test.passingPercent) : [];

  return (
    <>
      <Link href={withLocale(locale, "/teacher/tests")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t.title}
      </Link>
      <PageHeader
        title={test.title}
        subtitle={[test.courseTitle, fmt(t.student.questions, { n: test.questions }), fmt(t.student.minutes, { n: test.timeLimitMin }), test.passingPercent ? fmt(t.student.passMark, { n: test.passingPercent }) : null].filter(Boolean).join(" · ")}
        actions={
          <>
            <Badge tone={STATUS_TONES[test.status]} dot>{t.status[test.status]}</Badge>
            <ButtonLink size="sm" variant="outline" href={withLocale(locale, `/teacher/tests/${test.id}/edit`)}>
              <Pencil className="size-3.5" aria-hidden="true" />
              {dict.common.edit}
            </ButtonLink>
            <TestActions testId={test.id} status={test.status} />
          </>
        }
      />

      <TableShell className="mb-6">
        <Table>
          <THead>
            <tr>
              <TH>{r.student}</TH>
              <TH>{r.state}</TH>
              {test.retakes && <TH className="text-center">{r.attempts}</TH>}
              <TH className="text-center">{r.score}</TH>
              <TH>{r.result}</TH>
              <TH className="text-center">{r.time}</TH>
              <TH className="text-center">{r.violations}</TH>
              <TH>{dict.common.actions}</TH>
            </tr>
          </THead>
          <tbody>
            {rows.length === 0 && <TableEmpty colSpan={test.retakes ? 8 : 7}>{dict.common.empty}</TableEmpty>}
            {rows.map((row) => (
              <TR key={row.studentId}>
                <TD>
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={row.name} hue={row.hue} size="md" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{row.name}</p>
                      {row.email && <p className="truncate text-xs text-muted">{row.email}</p>}
                    </div>
                  </div>
                </TD>
                <TD><Badge tone={STATUS_TONES[row.state]} dot>{r[row.state]}</Badge></TD>
                {test.retakes && <TD className="text-center tabular-nums">{row.attempts || "–"}</TD>}
                <TD className="whitespace-nowrap text-center tabular-nums">{row.score === undefined ? "–" : `${row.score}/${row.total}`}</TD>
                <TD><ResultBadge t={r} percent={row.percent} passed={row.passed} pending={row.pending} /></TD>
                <TD className="text-center tabular-nums">{minutes(row.seconds)}</TD>
                <TD className="text-center tabular-nums">{row.violations || "–"}</TD>
                <TD>
                  {row.attemptId && <ButtonLink size="sm" variant="soft" href={withLocale(locale, `/teacher/tests/${test.id}/attempts/${row.attemptId}`)}>{r.answers}</ButtonLink>}
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </TableShell>

      {topics.length > 0 && <TopicList t={r} title={r.topics} hint={r.topicsHint} stats={topics} />}

      {weak.length > 0 && <PracticePanel testId={test.id} topics={weak.map(({ topic, percent }) => ({ topic, percent }))} bar={Math.max(PRACTICE.weakBelow, test.passingPercent ?? 0)} count={PRACTICE.count} />}

      {hardest.length > 0 && (
        <RimCard>
          <h2 className="text-base font-semibold text-ink">{r.hardest}</h2>
          <ul className="mt-3 space-y-2">
            {hardest.map((q) => (
              <li key={q.id} className="flex items-start justify-between gap-4 text-sm">
                <span className="min-w-0 break-words text-ink-2">{q.text}</span>
                <Badge tone={q.correct < 50 ? "bad" : "warn"}>{fmt(r.correctRate, { n: q.correct })}</Badge>
              </li>
            ))}
          </ul>
        </RimCard>
      )}
    </>
  );
}
