import { Clock, Timer, UserCheck, Users } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { cn } from "@/lib/cn";
import { formatKey, formatNumber, formatRelative } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { USAGE_RANGES, formatDuration, type UsageRange } from "@/lib/usage";
import type { UsageOverview } from "@/server/dal/usage.dal";
import type { Locale } from "@/types";
import { ShareList } from "./ShareList";

export function UsageOverviewView({ data, locale, range }: { data: UsageOverview; locale: Locale; range: UsageRange }) {
  const t = getDictionary(locale);
  const a = t.admin.analytics;
  const dur = (s: number) => formatDuration(s, a.units);
  const areaName = (key: string) => (a.areaNames as Record<string, string>)[key] ?? key;
  const k = data.kpi;
  const labels = data.keys.map((key) => formatKey(key, locale, { day: "numeric", month: "short" }));
  const empty = k.sessions === 0;
  const rangeLabel = { 7: a.range.d7, 30: a.range.d30, 90: a.range.d90 } as const;

  return (
    <>
      <PageHeader
        title={a.title}
        subtitle={a.subtitle}
        actions={
          <nav aria-label={a.range.label} className="inline-flex gap-1 rounded-2xl bg-raised p-1">
            {USAGE_RANGES.map((r) => (
              <Link
                key={r}
                href={`${withLocale(locale, "/admin/analytics")}?range=${r}`}
                aria-current={r === range ? "page" : undefined}
                className={cn("whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors", r === range ? "bg-surface text-brand-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
              >
                {rangeLabel[r]}
              </Link>
            ))}
          </nav>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard
          label={a.kpi.activeUsers}
          value={formatNumber(k.activeUsers, locale)}
          icon={<Users />}
          deltaPct={k.usersDeltaPct}
          deltaLabel={a.kpi.vsPrev}
          hint={fmt(a.kpi.ofTotal, { total: formatNumber(k.totalUsers, locale) })}
        />
        <KpiStatCard
          label={a.kpi.timeSpent}
          value={dur(k.seconds)}
          icon={<Clock />}
          deltaPct={k.secondsDeltaPct}
          deltaLabel={a.kpi.vsPrev}
          hint={fmt(a.kpi.sessions, { n: formatNumber(k.sessions, locale) })}
        />
        <KpiStatCard label={a.kpi.avgSession} value={dur(k.avgSessionSeconds)} icon={<Timer />} />
        <KpiStatCard label={a.kpi.perUser} value={dur(k.avgPerActiveUserSeconds)} icon={<UserCheck />} hint={fmt(a.kpi.stickiness, { pct: k.stickinessPct })} />
      </div>

      {empty ? (
        <RimCard className="mt-6">
          <EmptyState icon={<Clock />} title={a.empty} />
        </RimCard>
      ) : (
        <>
          <RimCard className="mt-6">
            <SectionTitle title={a.reach.title} />
            <dl className="grid grid-cols-3 gap-4 text-center">
              {[
                [a.reach.today, k.dau],
                [a.reach.week, k.wau],
                [a.reach.month, k.mau],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dd className="text-2xl font-bold tabular-nums text-ink">{formatNumber(Number(value), locale)}</dd>
                  <dt className="mt-1 text-xs text-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </RimCard>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <RimCard>
              <SectionTitle title={a.daily.users.title} subtitle={a.daily.users.subtitle} />
              <ActivityChart labels={labels} values={data.daily.activeUsers} ariaLabel={a.daily.users.title} />
            </RimCard>
            <RimCard>
              <SectionTitle title={a.daily.minutes.title} subtitle={a.daily.minutes.subtitle} />
              <ActivityChart labels={labels} values={data.daily.minutes} ariaLabel={a.daily.minutes.title} suffix={a.daily.minutes.suffix} />
            </RimCard>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <RimCard>
              <SectionTitle title={a.where.title} subtitle={a.where.subtitle} />
              <ShareList
                empty={a.empty}
                rows={data.byArea.map((r) => ({
                  key: r.area,
                  label: areaName(r.area),
                  value: `${dur(r.seconds)} · ${r.share}%`,
                  hint: fmt(a.where.users, { n: formatNumber(r.users, locale) }),
                  weight: r.seconds,
                }))}
              />
            </RimCard>
            <div className="space-y-6">
              <RimCard>
                <SectionTitle title={a.roles.title} />
                <ShareList
                  empty={a.empty}
                  rows={data.byRole.map((r) => ({
                    key: r.role,
                    label: t.common.roles[r.role],
                    value: dur(r.seconds),
                    hint: fmt(a.roles.activeOf, { active: r.users, total: r.totalUsers }),
                    weight: r.seconds,
                  }))}
                />
              </RimCard>
              <RimCard>
                <SectionTitle title={a.devices.title} />
                <ShareList
                  empty={a.empty}
                  rows={data.byDevice.map((r) => ({ key: r.device, label: a.devices[r.device], value: `${r.share}%`, weight: r.seconds }))}
                />
              </RimCard>
              <RimCard>
                <SectionTitle title={a.languages.title} />
                <ShareList
                  empty={a.empty}
                  rows={data.byLocale.map((r) => ({ key: r.locale, label: (a.languages as Record<string, string>)[r.locale] ?? r.locale, value: `${r.share}%`, weight: r.seconds }))}
                />
              </RimCard>
            </div>
          </div>

          {data.byCourse.length > 0 && (
            <RimCard className="mt-6">
              <SectionTitle title={a.courses.title} subtitle={a.courses.subtitle} />
              <ShareList
                empty={a.empty}
                rows={data.byCourse.map((c) => ({ key: c.id, label: c.title, value: dur(c.seconds), hint: fmt(a.courses.learners, { n: formatNumber(c.learners, locale) }), weight: c.seconds }))}
              />
            </RimCard>
          )}

          <section className="mt-6">
            <SectionTitle title={a.top.title} subtitle={a.top.subtitle} />
            <TableShell>
              <Table>
                <THead>
                  <tr>
                    <TH>{a.top.person}</TH>
                    <TH className="text-end">{a.top.time}</TH>
                    <TH className="text-end">{a.top.sessions}</TH>
                    <TH className="text-end">{a.top.days}</TH>
                    <TH>{a.top.main}</TH>
                    <TH>{a.top.last}</TH>
                  </tr>
                </THead>
                <tbody>
                  {data.topUsers.map((u) => (
                    <TR key={u.id}>
                      <TD>
                        <Link href={withLocale(locale, `/admin/users/${u.id}`)} className="flex items-center gap-3 hover:underline">
                          <Avatar name={u.name} hue={u.hue} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-ink">{u.name}</span>
                            <Badge tone={u.role === "admin" ? "brand" : u.role === "teacher" ? "info" : "neutral"} className="mt-0.5 !px-1.5 !py-0.5 text-[10px]">
                              {t.common.roles[u.role]}
                            </Badge>
                          </span>
                        </Link>
                      </TD>
                      <TD className="text-end font-semibold tabular-nums text-ink">{dur(u.seconds)}</TD>
                      <TD className="text-end tabular-nums">{u.sessions}</TD>
                      <TD className="text-end tabular-nums">{u.activeDays}</TD>
                      <TD className="max-w-48 truncate text-ink-2">{u.topArea ? areaName(u.topArea) : "–"}</TD>
                      <TD className="whitespace-nowrap text-muted">{formatRelative(u.lastSeenAt, locale)}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            </TableShell>
          </section>
          <p className="mt-6 text-xs text-muted">{a.note}</p>
        </>
      )}
    </>
  );
}
