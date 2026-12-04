import { DollarSign, Gauge, Star, Users } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { Rating } from "@/components/ui/Rating";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { formatCurrency, formatKey } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { getTeacherAnalytics } from "@/server/dal/analytics.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.analytics.title };
}

export default async function TeacherAnalyticsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const a = t.teacher.analytics;
  const d = await getTeacherAnalytics();
  const labels = d.enrolments.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }));
  const total = d.buckets.notStarted + d.buckets.early + d.buckets.late + d.buckets.done;
  const funnel = [
    { label: a.funnel.notStarted, value: d.buckets.notStarted },
    { label: a.funnel.early, value: d.buckets.early },
    { label: a.funnel.late, value: d.buckets.late },
    { label: a.funnel.done, value: d.buckets.done },
  ];

  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={a.kpi.revenue} value={formatCurrency(d.kpi.revenue, locale)} icon={<DollarSign />} />
        <KpiStatCard label={a.kpi.students} value={d.kpi.students} icon={<Users />} />
        <KpiStatCard label={a.kpi.completion} value={`${d.kpi.completion}%`} icon={<Gauge />} />
        <KpiStatCard label={a.kpi.rating} value={d.kpi.rating ? d.kpi.rating.toFixed(1) : "–"} icon={<Star />} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <RimCard>
          <SectionTitle title={a.enrolments.title} subtitle={a.enrolments.subtitle} />
          <ActivityChart labels={labels} values={d.enrolments.values} ariaLabel={a.enrolments.title} />
        </RimCard>
        <RimCard>
          <SectionTitle title={t.teacher.overview.kpi.revenue} subtitle={a.enrolments.subtitle} />
          <ActivityChart labels={labels} values={d.revenue.values} ariaLabel={t.teacher.overview.kpi.revenue} prefix="$" />
        </RimCard>
      </div>

      <RimCard className="mt-6">
        <SectionTitle title={a.funnel.title} subtitle={a.funnel.subtitle} />
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {funnel.map((f) => (
            <li key={f.label}>
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="text-ink-2">{f.label}</span>
                <span className="font-semibold text-ink tabular-nums">{f.value}</span>
              </div>
              <ProgressBar value={total ? (f.value / total) * 100 : 0} label={f.label} />
            </li>
          ))}
        </ul>
      </RimCard>

      <section className="mt-6">
        <SectionTitle title={a.byCourse.title} subtitle={a.byCourse.subtitle} />
        <TableShell>
          <Table>
            <THead>
              <tr>
                <TH>{t.teacher.courses.table.course}</TH>
                <TH className="text-end">{t.teacher.overview.kpi.enrolments}</TH>
                <TH className="min-w-44">{a.byCourse.completion}</TH>
                <TH>{t.common.rating}</TH>
                <TH className="text-end">{t.teacher.overview.kpi.revenue}</TH>
              </tr>
            </THead>
            <tbody>
              {d.perCourse.length === 0 && <TableEmpty colSpan={5}>{t.common.empty}</TableEmpty>}
              {d.perCourse.map((c) => (
                <TR key={c.id}>
                  <TD className="max-w-72 truncate font-semibold text-ink">{c.title}</TD>
                  <TD className="text-end tabular-nums">{c.enrolments}</TD>
                  <TD>
                    <div className="flex items-center gap-3">
                      <ProgressBar value={c.completion} className="flex-1" label={a.byCourse.completion} />
                      <span className="w-10 text-end text-xs font-semibold tabular-nums">{c.completion}%</span>
                    </div>
                  </TD>
                  <TD>
                    <Rating value={c.rating} />
                  </TD>
                  <TD className="text-end font-medium tabular-nums text-ink">{formatCurrency(c.revenue, locale)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        </TableShell>
      </section>
    </>
  );
}
