import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { ProgressBar } from "@/components/ui/Progress";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { RosterEntryDto } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";

/** Enrolment roster: one row per student × course with progress. */
export function RosterTable({
  rows,
  locale,
  showCourse = true,
  footer,
}: {
  rows: RosterEntryDto[];
  locale: Locale;
  showCourse?: boolean;
  footer?: React.ReactNode;
}) {
  const t = getDictionary(locale);
  const tt = t.teacher.students.table;
  // The attendance column exists only on the roster of one course, where the class register is known.
  const withAttendance = rows.some((r) => r.attendance);
  const cols = (showCourse ? 6 : 5) + (withAttendance ? 1 : 0);

  return (
    <TableShell footer={footer}>
      <Table>
        <THead>
          <tr>
            <TH>{tt.student}</TH>
            {showCourse && <TH>{tt.course}</TH>}
            <TH className="min-w-44">{tt.progress}</TH>
            <TH className="text-center">{tt.lessons}</TH>
            {withAttendance && <TH className="text-center">{tt.attendance}</TH>}
            <TH>{tt.status}</TH>
            <TH>{tt.enrolled}</TH>
          </tr>
        </THead>
        <tbody>
          {rows.length === 0 && <TableEmpty colSpan={cols}>{t.common.noResults}</TableEmpty>}
          {rows.map((r) => (
            <TR key={r.enrollmentId}>
              <TD>
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar src={r.student.avatar} name={r.student.name} hue={r.student.hue} size="md" />
                  <div className="min-w-0">
                    <Link href={withLocale(locale, `/teacher/students/${r.student.id}`)} className="block truncate font-semibold text-ink hover:text-brand-ink hover:underline">
                      {r.student.name}
                    </Link>
                    {r.student.email && <p className="truncate text-xs text-muted">{r.student.email}</p>}
                  </div>
                </div>
              </TD>
              {showCourse && (
                <TD>
                  <span className="line-clamp-2 max-w-64 text-ink-2">{r.courseTitle}</span>
                </TD>
              )}
              <TD>
                <div className="flex items-center gap-3">
                  <ProgressBar value={r.progress} label={tt.progress} className="min-w-24 flex-1" />
                  <span className="w-10 text-end text-xs font-semibold tabular-nums text-ink">{r.progress}%</span>
                </div>
              </TD>
              <TD className="whitespace-nowrap text-center tabular-nums">
                {r.lessonsDone}/{r.lessons}
              </TD>
              {withAttendance && (
                <TD className="whitespace-nowrap text-center tabular-nums">
                  {r.attendance && r.attendance.marked > 0 ? (
                    <Badge tone={r.attendance.rate >= 80 ? "ok" : r.attendance.rate >= 60 ? "warn" : "bad"}>
                      {r.attendance.present}/{r.attendance.marked} · {r.attendance.rate}%
                    </Badge>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </TD>
              )}
              <TD>
                <Badge tone={STATUS_TONE[r.state] ?? "neutral"} dot>
                  {t.status[r.state]}
                </Badge>
              </TD>
              <TD className="whitespace-nowrap text-muted" title={fmt(t.student.courses.table.lessonsOf, { done: r.lessonsDone, total: r.lessons })}>
                {formatDate(r.enrolledAt, locale)}
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
