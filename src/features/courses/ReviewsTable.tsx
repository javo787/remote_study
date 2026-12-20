import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { Stars } from "@/components/ui/Rating";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDate } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import type { ReviewDto } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";

export function ReviewsTable({ rows, locale, footer }: { rows: ReviewDto[]; locale: Locale; footer?: React.ReactNode }) {
  const t = getDictionary(locale);
  const tt = t.teacher.reviews.table;

  return (
    <TableShell footer={footer}>
      <Table className="min-w-[760px]">
        <THead>
          <tr>
            <TH>{tt.student}</TH>
            <TH>{tt.course}</TH>
            <TH>{tt.rating}</TH>
            <TH className="min-w-64">{tt.review}</TH>
            <TH>{tt.status}</TH>
          </tr>
        </THead>
        <tbody>
          {rows.length === 0 && <TableEmpty colSpan={5}>{t.common.noResults}</TableEmpty>}
          {rows.map((r) => (
            <TR key={r.id} className="align-top">
              <TD className="align-top">
                <div className="flex items-center gap-3">
                  <Avatar src={r.student.avatar} name={r.student.name} hue={r.student.hue} size="sm" />
                  <div className="min-w-0">
                    <p className="whitespace-nowrap font-semibold text-ink">{r.student.name}</p>
                    <p className="whitespace-nowrap text-xs text-muted">{formatDate(r.createdAt, locale)}</p>
                  </div>
                </div>
              </TD>
              <TD className="align-top">
                <span className="line-clamp-2 max-w-52">{r.courseTitle}</span>
              </TD>
              <TD className="align-top">
                <Stars value={r.rating} />
              </TD>
              <TD className="align-top">
                <p className="font-semibold text-ink">{r.title}</p>
                <p className="mt-0.5 line-clamp-3 max-w-md text-[13px] leading-relaxed text-muted">{r.text}</p>
              </TD>
              <TD className="align-top">
                <Badge tone={STATUS_TONE[r.status] ?? "neutral"} dot>
                  {t.status[r.status]}
                </Badge>
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
