import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { WorkBadge } from "@/features/homework/WorkBadge";
import { formatDateTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { listMyAssignments } from "@/server/dal/homework.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).homework.title };
}

export default async function StudentAssignmentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const h = getDictionary(locale).homework;
  const rows = await listMyAssignments();
  return (
    <>
      <PageHeader title={h.title} subtitle={h.subtitle} />
      {rows.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title={h.empty} />
      ) : (
        <ul className="space-y-3">
          {rows.map((a) => (
            <li key={a.id}>
              <Link href={withLocale(locale, `/dashboard/assignments/${a.id}`)} className="block rounded-3xl transition hover:ring-2 hover:ring-brand/40">
                <RimCard>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{a.title}</p>
                      <p className="truncate text-sm text-muted">{a.courseTitle}</p>
                      <p className="mt-1 text-xs text-ink-2">{fmt(h.due, { date: formatDateTime(a.dueAt, locale) })}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <WorkBadge status={a.status} late={a.late} locale={locale} />
                      {a.score !== undefined && <span className="text-sm font-semibold tabular-nums text-ink">{fmt(h.points, { score: a.score, max: a.maxScore })}</span>}
                    </div>
                  </div>
                </RimCard>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
