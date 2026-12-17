import { Repeat2 } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { CloseGroupButton } from "@/features/team/CloseGroupButton";
import { ResaleForm } from "@/features/team/ResaleForm";
import { formatCurrency } from "@/lib/date";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listResaleGroups, listResaleSources } from "@/server/dal/resale.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).senior.resale.title };
}

export default async function SeniorResalePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const r = t.senior.resale;
  const [sources, groups, showPrice] = await Promise.all([listResaleSources(), listResaleGroups(), arePaymentsEnabled()]);

  const facts = (g: (typeof groups)[number]): Array<[string, string]> => [
    [r.list.source, g.sourceTitle],
    [r.list.teacher, g.teacherName],
    ...(showPrice ? ([[r.list.price, g.price === 0 ? t.common.free : formatCurrency(g.price, locale)]] as Array<[string, string]>) : []),
    [r.list.students, String(g.students)],
    [r.list.mentors, String(g.mentors)],
  ];

  return (
    <>
      <PageHeader title={r.title} subtitle={r.subtitle} />
      <ResaleForm sources={sources} showPrice={showPrice} />
      <h2 className="mb-3 text-sm font-semibold text-ink">{r.list.title}</h2>
      {groups.length === 0 ? (
        <EmptyState icon={<Repeat2 />} title={r.list.empty} />
      ) : (
        <ul className="grid gap-4">
          {groups.map((g) => (
            <li key={g.id}>
              <RimCard>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{g.title}</p>
                    <p className="mt-1 text-xs text-muted">
                      {r.list.code}:{" "}
                      <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[13px] font-semibold tracking-wider text-ink">{g.code ?? "—"}</span>
                    </p>
                  </div>
                  {g.status === "archived" ? (
                    <Badge tone="neutral">{r.list.closed}</Badge>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <ButtonLink href={withLocale(locale, `/teacher/courses/${g.id}/students`)} size="sm" variant="outline">
                        {r.list.manage}
                      </ButtonLink>
                      <CloseGroupButton courseId={g.id} />
                    </div>
                  )}
                </div>
                <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-5">
                  {facts(g).map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="truncate font-medium text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </RimCard>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
