import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { AddMemberForm } from "@/features/team/AddMemberForm";
import { RemoveMemberButton } from "@/features/team/RemoveMemberButton";
import { fmt, getDictionary } from "@/lib/i18n";
import { daysSince, listTeam } from "@/server/dal/team.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).senior.team.title };
}

export default async function SeniorTeamPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const s = t.senior.team;
  const members = await listTeam();

  const lastActive = (day: string | null) => {
    if (!day) return s.active.never;
    const n = daysSince(day);
    return n === 0 ? s.active.today : n === 1 ? s.active.yesterday : fmt(s.active.daysAgo, { n });
  };

  return (
    <>
      <PageHeader title={s.title} subtitle={s.subtitle} />
      <AddMemberForm />
      <TableShell>
        <Table>
          <THead>
            <tr>
              <TH>{s.table.person}</TH>
              <TH>{s.table.role}</TH>
              <TH className="text-center">{s.table.courses}</TH>
              <TH className="text-center">{s.table.students}</TH>
              <TH>{s.table.lastActive}</TH>
              <TH>{s.table.status}</TH>
              <TH className="text-end">{s.table.actions}</TH>
            </tr>
          </THead>
          <tbody>
            {members.length === 0 && <TableEmpty colSpan={7}>{s.empty}</TableEmpty>}
            {members.map((m) => (
              <TR key={m.id}>
                <TD>
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={m.name} hue={m.hue} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{m.name}</p>
                      <p className="truncate text-xs text-muted">{m.email}</p>
                    </div>
                  </div>
                </TD>
                <TD>
                  <Badge tone={m.role === "teacher" ? "info" : "neutral"}>{t.common.roles[m.role]}</Badge>
                </TD>
                <TD className="text-center tabular-nums">{m.courses}</TD>
                <TD className="text-center tabular-nums">{m.students}</TD>
                <TD className="whitespace-nowrap text-sm text-muted">{lastActive(m.lastActiveDay)}</TD>
                <TD>
                  <Badge tone={m.status === "active" ? "ok" : "bad"} dot>
                    {s.status[m.status]}
                  </Badge>
                </TD>
                <TD className="text-end">
                  <RemoveMemberButton memberId={m.id} name={m.name} />
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </TableShell>
    </>
  );
}
