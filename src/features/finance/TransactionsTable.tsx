import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatCurrency, formatDate } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import type { listPayouts, listTransactions } from "@/server/dal/finance.dal";
import type { Locale } from "@/types";
import { MarkPaidButton } from "./MarkPaidButton";

type Transactions = Awaited<ReturnType<typeof listTransactions>>;
type Payouts = Awaited<ReturnType<typeof listPayouts>>;

export function TransactionsTable({ rows, locale }: { rows: Transactions; locale: Locale }) {
  const t = getDictionary(locale);
  const tt = t.admin.finance.transactions.table;
  return (
    <TableShell>
      <Table className="min-w-[820px]">
        <THead>
          <tr>
            <TH>{tt.id}</TH>
            <TH>{tt.student}</TH>
            <TH>{tt.course}</TH>
            <TH className="text-end">{tt.amount}</TH>
            <TH>{tt.method}</TH>
            <TH>{tt.status}</TH>
            <TH>{tt.date}</TH>
          </tr>
        </THead>
        <tbody>
          {rows.length === 0 && <TableEmpty colSpan={7}>{t.common.empty}</TableEmpty>}
          {rows.map((r) => (
            <TR key={r.id}>
              <TD className="font-mono text-xs">{r.id}</TD>
              <TD>
                <span className="flex items-center gap-2.5">
                  <Avatar src={r.student.avatar} name={r.student.name} hue={r.student.hue} size="sm" />
                  <span className="truncate font-medium text-ink">{r.student.name}</span>
                </span>
              </TD>
              <TD className="max-w-60 truncate">{r.courseTitle}</TD>
              <TD className="text-end font-semibold tabular-nums text-ink">{formatCurrency(r.amount, locale)}</TD>
              <TD>{t.admin.finance.methods[r.method as keyof typeof t.admin.finance.methods] ?? r.method}</TD>
              <TD>
                <Badge tone={STATUS_TONE[r.status] ?? "neutral"} dot>
                  {t.status[r.status as keyof typeof t.status] ?? r.status}
                </Badge>
              </TD>
              <TD className="whitespace-nowrap">{formatDate(r.createdAt, locale)}</TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}

export function PayoutsPanel({ rows, locale }: { rows: Payouts; locale: Locale }) {
  const t = getDictionary(locale);
  const tt = t.admin.finance.payouts.table;
  return (
    <TableShell>
      <Table className="min-w-[560px]">
        <THead>
          <tr>
            <TH>{tt.instructor}</TH>
            <TH>{tt.period}</TH>
            <TH className="text-end">{tt.amount}</TH>
            <TH>{tt.status}</TH>
            <TH>
              <span className="sr-only">{t.common.actions}</span>
            </TH>
          </tr>
        </THead>
        <tbody>
          {rows.length === 0 && <TableEmpty colSpan={5}>{t.common.empty}</TableEmpty>}
          {rows.map((p) => (
            <TR key={p.id}>
              <TD>
                <span className="flex items-center gap-2.5">
                  <Avatar src={p.instructor.avatar} name={p.instructor.name} hue={p.instructor.hue} size="sm" />
                  <span className="truncate font-medium text-ink">{p.instructor.name}</span>
                </span>
              </TD>
              <TD className="whitespace-nowrap">{formatDate(p.periodEnd, locale)}</TD>
              <TD className="text-end font-semibold tabular-nums text-ink">{formatCurrency(p.amount, locale)}</TD>
              <TD>
                <Badge tone={STATUS_TONE[p.status] ?? "neutral"} dot>
                  {t.status[p.status as keyof typeof t.status] ?? p.status}
                </Badge>
              </TD>
              <TD className="text-end">{p.status !== "paid" && <MarkPaidButton id={p.id} />}</TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
