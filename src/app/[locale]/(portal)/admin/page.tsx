import { BookOpenCheck, ClipboardCheck, Banknote, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { dayPart, formatCurrency, formatDate, formatKey } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getAdminOverview } from "@/server/dal/analytics.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { resolveLocale } from "@/server/locale";
import { roleTone } from "@/lib/rbac";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).nav.items.overview };
}

export default async function AdminOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const o = t.admin.overview;
  const user = await verifySession(locale);
  const [d, payments] = await Promise.all([getAdminOverview(), arePaymentsEnabled()]);
  const vs = t.common.vsLastWeek;
  const maxTop = Math.max(1, ...d.topCourses.map((c) => c.amount));

  return (
    <>
      <PageHeader title={fmt(o.greeting, { greeting: t.common.greeting[dayPart()], name: user.name.split(" ")[0] ?? user.name })} subtitle={o.subtitle} />

      <div className={`grid gap-4 sm:grid-cols-2 ${payments ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        <KpiStatCard label={o.kpi.users} value={d.kpi.users} icon={<Users />} deltaPct={d.delta.users.pct} deltaLabel={vs} />
        <KpiStatCard label={o.kpi.courses} value={d.kpi.courses} icon={<BookOpenCheck />} deltaPct={d.delta.courses.pct} deltaLabel={vs} />
        {payments && <KpiStatCard label={o.kpi.revenue} value={formatCurrency(d.kpi.revenue, locale)} icon={<Banknote />} deltaPct={d.delta.revenue.pct} deltaLabel={vs} />}
        <KpiStatCard label={o.kpi.pending} value={d.kpi.pending} icon={<ClipboardCheck />} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RimCard>
          <SectionTitle title={o.activity.title} subtitle={o.activity.subtitle} />
          <ActivityChart labels={d.signups.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }))} values={d.signups.values} ariaLabel={o.activity.title} />
        </RimCard>
        <RimCard>
          <SectionTitle
            title={o.queue.title}
            subtitle={o.queue.subtitle}
            action={
              <ButtonLink href={withLocale(locale, "/admin/courses/approvals")} variant="ghost" size="sm">
                {t.common.viewAll}
              </ButtonLink>
            }
          />
          {d.queue.length === 0 ? (
            <p className="text-sm text-muted">{o.queue.empty}</p>
          ) : (
            <ul className="space-y-3">
              {d.queue.map((c) => (
                <li key={c.id} className="rounded-2xl bg-raised p-3.5">
                  <p className="line-clamp-2 text-sm font-semibold text-ink">{c.title}</p>
                  <p className="mt-1 text-xs text-muted">
                    {c.instructor.name} · {formatDate(c.submittedAt, locale)}
                  </p>
                  <Link href={withLocale(locale, "/admin/courses/approvals")} className="mt-2 inline-block text-xs font-semibold text-brand-ink hover:underline">
                    {o.queue.review}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </RimCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <RimCard>
          <SectionTitle title={o.recent.title} subtitle={o.recent.subtitle} />
          <ul className="divide-y divide-line/70">
            {d.newest.map((u) => (
              <li key={u.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Avatar src={u.avatar} name={u.name} hue={u.hue} size="md" />
                <div className="min-w-0 flex-1">
                  <Link href={withLocale(locale, `/admin/users/${u.id}`)} className="block truncate text-sm font-semibold text-ink hover:text-brand-ink hover:underline">
                    {u.name}
                  </Link>
                  <p className="text-xs text-muted">{formatDate(u.joinedAt, locale)}</p>
                </div>
                <Badge tone={roleTone(u.role)}>{t.common.roles[u.role]}</Badge>
              </li>
            ))}
          </ul>
        </RimCard>
        {payments && (
          <RimCard>
            <SectionTitle title={o.revenue.title} subtitle={o.revenue.subtitle} />
            {d.topCourses.length === 0 ? (
              <p className="text-sm text-muted">{t.common.empty}</p>
            ) : (
              <ol className="space-y-4">
                {d.topCourses.map((c, i) => (
                  <li key={c.id}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-medium text-ink">
                        <span className="me-2 text-muted tabular-nums">{i + 1}.</span>
                        {c.title}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-ink">{formatCurrency(c.amount, locale)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--st-neutral-bg)]" role="presentation">
                      <div className="h-full rounded-full" style={{ width: `${(c.amount / maxTop) * 100}%`, background: `hsl(${c.hue} 85% 55%)` }} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </RimCard>
        )}
      </div>
    </>
  );
}
