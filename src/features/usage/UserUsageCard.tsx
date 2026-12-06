import { Laptop, Smartphone } from "lucide-react";
import { RimCard } from "@/components/ui/RimCard";
import { SectionTitle } from "@/components/ui/PageHeader";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { formatDateTime, formatKey, formatNumber, formatRelative } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import { formatDuration } from "@/lib/usage";
import type { UserUsage } from "@/server/dal/usage.dal";
import type { Locale } from "@/types";
import { ShareList } from "./ShareList";

/** One person's usage for the admin: when they show up, for how long, where, and on what. */
export function UserUsageCard({ usage, locale }: { usage: UserUsage; locale: Locale }) {
  const t = getDictionary(locale);
  const a = t.admin.analytics;
  const dur = (s: number) => formatDuration(s, a.units);
  const areaName = (key: string) => (a.areaNames as Record<string, string>)[key] ?? key;
  const { totals } = usage;

  return (
    <RimCard>
      <SectionTitle title={a.user.title} subtitle={fmt(a.user.subtitle, { days: usage.range })} />
      {totals.sessions === 0 ? (
        <p className="text-sm text-muted">{a.user.never}</p>
      ) : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              [a.kpi.timeSpent, dur(totals.seconds)],
              [a.top.sessions, formatNumber(totals.sessions, locale)],
              [a.top.days, formatNumber(totals.activeDays, locale)],
              [a.kpi.avgSession, dur(totals.avgSessionSeconds)],
            ].map(([label, value]) => (
              <div key={label}>
                <dd className="text-xl font-bold tabular-nums text-ink">{value}</dd>
                <dt className="mt-0.5 text-xs text-muted">{label}</dt>
              </div>
            ))}
          </dl>
          {totals.lastSeenAt && (
            <p className="text-xs text-muted">
              {a.top.last}: {formatRelative(totals.lastSeenAt, locale)}
            </p>
          )}

          <ActivityChart
            labels={usage.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }))}
            values={usage.seconds.map((s) => Math.round(s / 60))}
            ariaLabel={a.daily.minutes.title}
            suffix={a.daily.minutes.suffix}
            height={160}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-ink">{a.user.where}</h3>
              <ShareList
                empty={a.empty}
                rows={usage.areas.slice(0, 8).map((r) => ({ key: r.area, label: areaName(r.area), value: `${dur(r.seconds)} · ${r.share}%`, weight: r.seconds }))}
              />
            </div>
            {usage.courses.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-semibold text-ink">{a.user.courses}</h3>
                <ShareList empty={a.empty} rows={usage.courses.slice(0, 8).map((c) => ({ key: c.id, label: c.title, value: dur(c.seconds), weight: c.seconds }))} />
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-ink">{a.user.recent}</h3>
            <ul className="divide-y divide-line/70 text-sm">
              {usage.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex min-w-0 items-center gap-2.5">
                    {r.device === "mobile" ? <Smartphone className="size-4 shrink-0 text-muted" aria-label={a.devices.mobile} /> : <Laptop className="size-4 shrink-0 text-muted" aria-label={a.devices.desktop} />}
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{r.topArea ? areaName(r.topArea) : "–"}</span>
                      <span className="block text-xs text-muted">{formatDateTime(r.startedAt, locale)}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink-2">{dur(r.seconds)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </RimCard>
  );
}
