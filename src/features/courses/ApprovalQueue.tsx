import { ClipboardCheck } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { CourseCover } from "@/components/ui/CourseCover";
import { EmptyState } from "@/components/ui/EmptyState";
import { RimCard } from "@/components/ui/RimCard";
import { formatCurrency, formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { listApprovalQueue } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { ApprovalActions } from "./ApprovalActions";

type Queue = Awaited<ReturnType<typeof listApprovalQueue>>;

export async function ApprovalQueue({ items, locale }: { items: Queue; locale: Locale }) {
  const t = getDictionary(locale);
  const a = t.admin.approvals;
  const showPrice = await arePaymentsEnabled();
  if (items.length === 0) {
    return (
      <RimCard pad="none">
        <EmptyState icon={<ClipboardCheck />} title={a.empty} />
      </RimCard>
    );
  }
  return (
    <ul className="space-y-5">
      {items.map((c) => (
        <li key={c.id}>
          <RimCard as="article" pad="none" className="overflow-hidden">
            <div className="grid gap-0 md:grid-cols-[16rem_minmax(0,1fr)]">
              <CourseCover src={c.cover} hue={c.hue} icon={c.categoryIcon} className="aspect-[16/9] md:aspect-auto md:min-h-full" />
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="brand">{c.categoryName}</Badge>
                  <Badge tone="neutral">{c.format === "live" ? t.format.live : t.format.recorded}</Badge>
                  <Badge tone="neutral">{t.common.levels[c.level]}</Badge>
                  {showPrice && <Badge tone="info">{c.price === 0 ? t.common.free : formatCurrency(c.price, locale)}</Badge>}
                </div>
                <h2 className="mt-3 text-lg font-semibold text-ink">{c.title}</h2>
                <p className="mt-1.5 line-clamp-3 max-w-3xl text-sm text-ink-2">{c.summary}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
                  <span className="inline-flex items-center gap-2">
                    <Avatar src={c.instructor.avatar} name={c.instructor.name} hue={c.instructor.hue} size="xs" />
                    {c.instructor.name}
                  </span>
                  <span>{fmt(a.submitted, { date: formatDate(c.submittedAt ?? c.createdAt, locale) })}</span>
                  <span>{fmt(a.curriculum, { modules: c.moduleCount, lessons: c.lessons })}</span>
                </div>
                <details className="mt-4 rounded-xl bg-raised/60 px-4 py-3 text-sm">
                  <summary className="cursor-pointer font-semibold text-ink">{t.teacher.detail.curriculum}</summary>
                  <ol className="mt-3 space-y-1.5 text-ink-2">
                    {c.modules.map((m, i) => (
                      <li key={m.id} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {i + 1}. {m.title}
                        </span>
                        <span className="shrink-0 text-xs text-muted">{fmt(t.common.lessonsCount, { n: m.lessons })}</span>
                      </li>
                    ))}
                  </ol>
                </details>
                <div className="mt-5">
                  <ApprovalActions courseId={c.id} title={c.title} />
                </div>
              </div>
            </div>
          </RimCard>
        </li>
      ))}
    </ul>
  );
}
