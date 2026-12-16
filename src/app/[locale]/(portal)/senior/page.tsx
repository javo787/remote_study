import { BookOpen, CalendarClock, GraduationCap, UserCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { dayPart, formatDateTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getTeamOverview, needsAttention, type TeamSessionDto } from "@/server/dal/team.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).senior.overview.title };
}

export default async function SeniorOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const o = t.senior.overview;
  const user = await verifySession(locale);
  const d = await getTeamOverview();
  const issues = needsAttention(d.upcoming);

  const session = (s: TeamSessionDto) => (
    <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{s.title}</p>
        <p className="truncate text-xs text-muted">
          {s.courseTitle} · {s.teacherName}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {s.noLink && <Badge tone="warn">{o.attention.noLink}</Badge>}
        {s.noMentor && <Badge tone="warn">{o.attention.noMentor}</Badge>}
        <span className="whitespace-nowrap text-xs tabular-nums text-muted">{formatDateTime(s.startsAt, locale)}</span>
      </div>
    </li>
  );

  return (
    <>
      <PageHeader title={fmt(o.greeting, { greeting: t.common.greeting[dayPart()], name: user.name.split(" ")[0] ?? user.name })} subtitle={o.subtitle} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={o.kpi.teachers} value={d.totals.teachers} icon={<GraduationCap />} />
        <KpiStatCard label={o.kpi.mentors} value={d.totals.mentors} icon={<UserCheck />} />
        <KpiStatCard label={o.kpi.courses} value={d.totals.courses} icon={<BookOpen />} />
        <KpiStatCard label={o.kpi.students} value={d.totals.students} icon={<Users />} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <RimCard>
          <SectionTitle title={o.attention.title} subtitle={o.attention.subtitle} />
          {issues.length === 0 ? (
            <p className="text-sm text-muted">{o.attention.none}</p>
          ) : (
            <ul className="divide-y divide-line">{issues.map(session)}</ul>
          )}
        </RimCard>
        <RimCard>
          <SectionTitle title={o.upcoming.title} subtitle={o.upcoming.subtitle} />
          {d.upcoming.length === 0 ? (
            <EmptyState icon={<CalendarClock />} title={o.upcoming.empty} />
          ) : (
            <ul className="divide-y divide-line">{d.upcoming.map(session)}</ul>
          )}
        </RimCard>
      </div>

      <RimCard className="mt-6">
        <SectionTitle
          title={o.team.title}
          action={
            <ButtonLink href={withLocale(locale, "/senior/team")} size="sm" variant="outline">
              {o.team.open}
            </ButtonLink>
          }
        />
        {d.members.length === 0 ? (
          <p className="text-sm text-muted">{o.team.empty}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {d.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 rounded-xl bg-raised p-3">
                <Avatar name={m.name} hue={m.hue} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{m.name}</p>
                  <p className="truncate text-xs text-muted">{t.common.roles[m.role]}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RimCard>
    </>
  );
}
