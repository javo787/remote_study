import { ArrowLeft, Award, Banknote, BookOpen, GraduationCap, Mail, MapPin, Phone } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { formatCurrency, formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { getUserDetail } from "@/server/dal/users.dal";
import type { Locale } from "@/types";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { UserUsageCard } from "@/features/usage/UserUsageCard";
import type { UserUsage } from "@/server/dal/usage.dal";
import { UserAccountControls } from "./UserRowActions";
import { roleTone } from "@/lib/rbac";

type Detail = Awaited<ReturnType<typeof getUserDetail>>;

export async function UserDetailView({ detail, usage, locale, isSelf }: { detail: Detail; usage: UserUsage; locale: Locale; isSelf: boolean }) {
  const t = getDictionary(locale);
  const d = t.admin.userDetail;
  const { user } = detail;
  const showMoney = await arePaymentsEnabled();

  return (
    <>
      <Link href={withLocale(locale, "/admin/users")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {d.back}
      </Link>
      <PageHeader title={user.name} subtitle={user.headline} />

      <div className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <RimCard className="h-fit">
          <div className="flex flex-col items-center text-center">
            <Avatar src={user.avatar} name={user.name} hue={user.hue} size="xl" />
            <p className="mt-4 text-lg font-semibold text-ink">{user.name}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              <Badge tone={roleTone(user.role)}>{t.common.roles[user.role]}</Badge>
              <Badge tone={STATUS_TONE[user.status] ?? "neutral"} dot>
                {t.status[user.status]}
              </Badge>
              <Badge tone={user.verified ? "ok" : "warn"}>{user.verified ? t.status.verified : t.status.unverified}</Badge>
            </div>
          </div>
          <div className="mt-6">
            <SectionTitle title={d.account} />
          </div>
          <dl className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <Mail className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <dd className="min-w-0 truncate text-ink-2">{user.email}</dd>
            </div>
            {user.phone && (
              <div className="flex items-center gap-3">
                <Phone className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <dd className="text-ink-2">{user.phone}</dd>
              </div>
            )}
            {user.country && (
              <div className="flex items-center gap-3">
                <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <dd className="text-ink-2">{user.country}</dd>
              </div>
            )}
            {detail.lead && (
              <div className="flex items-center gap-3">
                <GraduationCap className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <dd className="min-w-0 truncate text-ink-2">
                  {t.senior.admin.lead}:{" "}
                  <Link href={withLocale(locale, `/admin/users/${detail.lead.id}`)} className="font-medium text-ink hover:text-brand-ink hover:underline">
                    {detail.lead.name}
                  </Link>
                </dd>
              </div>
            )}
            <p className="text-xs text-muted">{fmt(d.joined, { date: formatDate(user.joinedAt, locale) })}</p>
          </dl>
          {user.bio && <p className="mt-4 text-sm leading-relaxed text-ink-2">{user.bio}</p>}
          <div className="mt-6 border-t border-line/70 pt-5">
            <UserAccountControls user={{ id: user.id, name: user.name, role: user.role, status: user.status }} isSelf={isSelf} />
          </div>
        </RimCard>

        <div className="space-y-6">
          <div className={`grid gap-4 sm:grid-cols-2 ${showMoney ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
            <KpiStatCard label={d.enrolled} value={detail.enrolled.length} icon={<BookOpen />} />
            <KpiStatCard label={d.teaching} value={detail.teaching.length} icon={<GraduationCap />} />
            <KpiStatCard label={d.certificates} value={detail.certificates} icon={<Award />} />
            {showMoney && <KpiStatCard label={d.spent} value={formatCurrency(detail.spent, locale)} icon={<Banknote />} />}
          </div>

          <UserUsageCard usage={usage} locale={locale} />

          <RimCard>
            <SectionTitle title={d.enrolled} />
            {detail.enrolled.length === 0 ? (
              <p className="text-sm text-muted">{d.none}</p>
            ) : (
              <ul className="space-y-4">
                {detail.enrolled.map((c) => (
                  <li key={c.id}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-medium text-ink">{c.title}</span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-2">{c.progress}%</span>
                    </div>
                    <ProgressBar value={c.progress} label={c.title} />
                  </li>
                ))}
              </ul>
            )}
          </RimCard>

          {user.role === "senior" && (
            <RimCard>
              <SectionTitle title={t.senior.admin.team} />
              {detail.team.length === 0 ? (
                <p className="text-sm text-muted">{t.senior.admin.empty}</p>
              ) : (
                <ul className="divide-y divide-line/70">
                  {detail.team.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <Link href={withLocale(locale, `/admin/users/${m.id}`)} className="min-w-0 truncate text-sm font-medium text-ink hover:text-brand-ink hover:underline">
                        {m.name}
                      </Link>
                      <Badge tone={roleTone(m.role)}>{t.common.roles[m.role]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </RimCard>
          )}

          {(user.role !== "student" || detail.teaching.length > 0) && (
            <RimCard>
              <SectionTitle title={d.teaching} />
              {detail.teaching.length === 0 ? (
                <p className="text-sm text-muted">{d.none}</p>
              ) : (
                <ul className="divide-y divide-line/70">
                  {detail.teaching.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <Link href={withLocale(locale, `/teacher/courses/${c.id}`)} className="min-w-0 truncate text-sm font-medium text-ink hover:text-brand-ink hover:underline">
                        {c.title}
                      </Link>
                      <Badge tone={STATUS_TONE[c.status] ?? "neutral"} dot>
                        {t.status[c.status]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </RimCard>
          )}
        </div>
      </div>
    </>
  );
}
