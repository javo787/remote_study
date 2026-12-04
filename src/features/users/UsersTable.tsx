import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDate } from "@/lib/date";
import { getDictionary, withLocale } from "@/lib/i18n";
import type { UserDto } from "@/server/dal/dto";
import type { Locale } from "@/types";
import { UserRowActions } from "./UserRowActions";

export function UsersTable({ users, locale, currentUserId, footer }: { users: UserDto[]; locale: Locale; currentUserId: string; footer?: React.ReactNode }) {
  const t = getDictionary(locale);
  const tt = t.admin.users.table;
  return (
    <TableShell footer={footer}>
      <Table className="min-w-[860px]">
        <THead>
          <tr>
            <TH>{tt.name}</TH>
            <TH>{tt.role}</TH>
            <TH>{tt.status}</TH>
            <TH>{tt.country}</TH>
            <TH>{tt.joined}</TH>
            <TH>
              <span className="sr-only">{tt.actions}</span>
            </TH>
          </tr>
        </THead>
        <tbody>
          {users.length === 0 && <TableEmpty colSpan={6}>{t.common.noResults}</TableEmpty>}
          {users.map((u) => (
            <TR key={u.id}>
              <TD>
                <Link href={withLocale(locale, `/admin/users/${u.id}`)} className="flex items-center gap-3 hover:text-brand-ink">
                  <Avatar name={u.name} hue={u.hue} size="md" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{u.name}</span>
                    <span className="block truncate text-xs text-muted">{u.email}</span>
                  </span>
                </Link>
              </TD>
              <TD>
                <Badge tone={u.role === "admin" ? "brand" : u.role === "teacher" ? "info" : "neutral"}>{t.common.roles[u.role]}</Badge>
              </TD>
              <TD>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={STATUS_TONE[u.status] ?? "neutral"} dot>
                    {t.status[u.status]}
                  </Badge>
                  {!u.verified && <Badge tone="warn">{t.status.unverified}</Badge>}
                </div>
              </TD>
              <TD>{u.country ?? "–"}</TD>
              <TD className="whitespace-nowrap">{formatDate(u.joinedAt, locale)}</TD>
              <TD className="text-end">
                <UserRowActions user={{ id: u.id, name: u.name, role: u.role, status: u.status }} isSelf={u.id === currentUserId} />
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
