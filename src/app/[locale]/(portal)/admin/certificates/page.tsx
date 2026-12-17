import { Download } from "lucide-react";
import type { Metadata } from "next";
import { ShieldCheck, ShieldOff, CalendarDays } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { CertificateStatusButton } from "@/features/certificates/CertificateStatusButton";
import { formatDate, dayKey } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { listAllCertificates } from "@/server/dal/certificates.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.certificates.title };
}

export default async function AdminCertificatesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const locale = await resolveLocale(params);
  const { page } = await searchParams;
  const t = getDictionary(locale);
  const a = t.admin.certificates;
  const all = await listAllCertificates();
  const month = dayKey(new Date()).slice(0, 7);
  const { rows, page: current, pageCount } = paginate(all, Number(page) || 1, 10);

  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiStatCard label={a.kpi.issued} value={all.filter((c) => c.status === "issued").length} icon={<ShieldCheck />} />
        <KpiStatCard label={a.kpi.revoked} value={all.filter((c) => c.status === "revoked").length} icon={<ShieldOff />} />
        <KpiStatCard label={a.kpi.thisMonth} value={all.filter((c) => dayKey(new Date(c.issuedAt)).startsWith(month)).length} icon={<CalendarDays />} />
      </div>
      <TableShell
        footer={
          <Pagination
            page={current}
            pageCount={pageCount}
            basePath={withLocale(locale, "/admin/certificates")}
            labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }}
          />
        }
      >
        <Table>
          <THead>
            <tr>
              <TH>{a.table.code}</TH>
              <TH>{a.table.student}</TH>
              <TH>{a.table.course}</TH>
              <TH>{a.table.issued}</TH>
              <TH>{a.table.status}</TH>
              <TH>
                <span className="sr-only">{a.table.actions}</span>
              </TH>
            </tr>
          </THead>
          <tbody>
            {rows.length === 0 && <TableEmpty colSpan={6}>{t.common.empty}</TableEmpty>}
            {rows.map((c) => (
              <TR key={c.id}>
                <TD className="font-mono text-xs font-semibold text-ink">{c.code}</TD>
                <TD>
                  <span className="flex items-center gap-2.5">
                    <Avatar src={c.student.avatar} name={c.student.name} hue={c.student.hue} size="sm" />
                    <span className="truncate font-medium text-ink">{c.student.name}</span>
                  </span>
                </TD>
                <TD className="max-w-64 truncate">{c.course.title}</TD>
                <TD className="whitespace-nowrap">{formatDate(c.issuedAt, locale)}</TD>
                <TD>
                  <Badge tone={STATUS_TONE[c.status] ?? "neutral"} dot>
                    {t.status[c.status]}
                  </Badge>
                </TD>
                <TD>
                  <span className="flex items-center justify-end gap-2">
                    <ButtonLink href={`/api/certificates/${c.id}/pdf?lang=${locale}`} prefetch={false} size="sm" variant="ghost" download>
                      <Download className="size-3.5" aria-hidden="true" />
                      {a.download}
                    </ButtonLink>
                    <CertificateStatusButton id={c.id} status={c.status} />
                  </span>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </TableShell>
    </>
  );
}
