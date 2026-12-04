import { Award, GraduationCap } from "lucide-react";
import Link from "@/components/ui/Link";
import { ProgressBar } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CertificateDto } from "@/server/dal/certificates.dal";
import type { Locale } from "@/types";

export function CertificateList({ items, activeId, basePath, locale }: { items: CertificateDto[]; activeId?: string; basePath: string; locale: Locale }) {
  const t = getDictionary(locale);
  return (
    <RimCard>
      <SectionTitle title={t.certificates.earned} />
      {items.length === 0 ? (
        <p className="text-sm text-muted">{t.certificates.earnedEmpty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((c) => {
            const on = c.id === activeId;
            return (
              <li key={c.id}>
                <Link
                  href={`${basePath}?id=${c.id}`}
                  aria-current={on ? "true" : undefined}
                  className={cn("flex items-center gap-3 rounded-2xl p-3 ring-1 ring-inset transition", on ? "bg-brand-dim ring-brand/40" : "ring-line hover:bg-raised")}
                >
                  <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full", on ? "bg-brand text-[var(--on-primary)]" : "bg-raised text-brand")}>
                    <Award className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{c.course.title}</span>
                    <span className="block text-xs text-muted">{fmt(t.certificates.issuedOn, { date: formatDate(c.issuedAt, locale) })}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </RimCard>
  );
}

export function CertificatesInProgress({ items, locale }: { items: Array<{ courseId: string; title: string; progress: number }>; locale: Locale }) {
  const t = getDictionary(locale);
  if (items.length === 0) return null;
  return (
    <RimCard>
      <SectionTitle title={t.certificates.inProgress} />
      <ul className="space-y-4">
        {items.map((i) => (
          <li key={i.courseId}>
            <div className="mb-1.5 flex items-center gap-2 text-sm">
              <GraduationCap className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium text-ink">{i.title}</span>
              <span className="shrink-0 text-xs text-muted tabular-nums">{fmt(t.certificates.complete, { n: i.progress })}</span>
            </div>
            <ProgressBar value={i.progress} label={i.title} />
          </li>
        ))}
      </ul>
    </RimCard>
  );
}
