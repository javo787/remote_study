import { FileCheck2, Plus } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { STATUS_TONES } from "@/features/tests/views";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listManagedTests, listTestCourseOptions } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).tests.title };
}

export default async function TeacherTestsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale).tests;
  const afterLesson = getDictionary(locale).check.badge;
  const [courses, tests] = await Promise.all([listTestCourseOptions(), listManagedTests()]);
  const add = courses.length > 0 && (
    <ButtonLink href={withLocale(locale, "/teacher/tests/new")}>
      <Plus className="size-4" aria-hidden="true" />
      {t.new}
    </ButtonLink>
  );

  return (
    <>
      <PageHeader title={t.title} subtitle={t.teacherSubtitle} actions={add || undefined} />
      {tests.length === 0 ? (
        <RimCard>
          <EmptyState icon={<FileCheck2 />} title={courses.length ? t.empty : t.needCourse} action={add || undefined} />
        </RimCard>
      ) : (
        <TableShell>
          <Table>
            <THead>
              <tr>
                <TH>{t.table.test}</TH>
                <TH>{t.table.course}</TH>
                <TH className="text-center">{t.table.questions}</TH>
                <TH className="text-center">{t.table.taken}</TH>
                <TH className="text-center">{t.table.average}</TH>
                <TH className="text-center">{t.table.toGrade}</TH>
                <TH>{t.table.status}</TH>
              </tr>
            </THead>
            <tbody>
              {tests.map((row) => (
                <TR key={row.id}>
                  <TD>
                    <Link href={withLocale(locale, `/teacher/tests/${row.id}`)} className="font-semibold text-ink hover:text-brand-ink hover:underline">
                      {row.title}
                    </Link>
                    {row.check && <Badge tone="brand" className="ms-2">{afterLesson}</Badge>}
                  </TD>
                  <TD><span className="line-clamp-2 max-w-64">{row.courseTitle}</span></TD>
                  <TD className="text-center tabular-nums">{row.questions}</TD>
                  <TD className="text-center tabular-nums">{row.taken}</TD>
                  <TD className="text-center tabular-nums">{row.average === null ? "–" : `${row.average}%`}</TD>
                  <TD className="text-center tabular-nums">{row.toGrade ? <Badge tone="warn">{row.toGrade}</Badge> : "–"}</TD>
                  <TD><Badge tone={STATUS_TONES[row.status]} dot>{t.status[row.status]}</Badge></TD>
                </TR>
              ))}
            </tbody>
          </Table>
        </TableShell>
      )}
    </>
  );
}
