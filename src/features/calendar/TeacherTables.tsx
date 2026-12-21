import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDateTime, formatTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { listTeacherAssignments, listTeacherSessions } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CancelSessionButton, CloseAssignmentButton, SessionLinkModal } from "./TeacherControls";

type Sessions = Awaited<ReturnType<typeof listTeacherSessions>>;
type Assignments = Awaited<ReturnType<typeof listTeacherAssignments>>;

function StatusBadge({ status, locale }: { status: string; locale: Locale }) {
  const t = getDictionary(locale);
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} dot>
      {t.status[status as keyof typeof t.status] ?? status}
    </Badge>
  );
}

export function SessionsTable({ sessions, locale }: { sessions: Sessions; locale: Locale }) {
  const t = getDictionary(locale);
  const tt = t.teacher.schedule.table;
  return (
    <TableShell>
      <Table>
        <THead>
          <tr>
            <TH>{tt.session}</TH>
            <TH>{tt.starts}</TH>
            <TH>{tt.duration}</TH>
            <TH>{t.teacher.schedule.linkColumn}</TH>
            <TH>{t.teacher.schedule.attendance.column}</TH>
            <TH>{t.check.table.column}</TH>
            <TH>{tt.status}</TH>
            <TH>
              <span className="sr-only">{tt.actions}</span>
            </TH>
          </tr>
        </THead>
        <tbody>
          {sessions.length === 0 && <TableEmpty colSpan={8}>{t.teacher.schedule.empty}</TableEmpty>}
          {sessions.map((s) => (
            <TR key={s.id}>
              <TD>
                <p className="font-semibold text-ink">{s.title}</p>
                <p className="text-xs text-muted">{s.courseTitle}</p>
              </TD>
              <TD className="whitespace-nowrap">{formatDateTime(s.startsAt, locale)}</TD>
              <TD>{fmt(t.common.minutes, { n: s.durationMin })}</TD>
              <TD>
                {s.meetingUrl ? (
                  <p className="font-medium text-ink">{t.teacher.schedule.link.set}</p>
                ) : (
                  <p className="text-muted">{t.teacher.schedule.link.none}</p>
                )}
                {s.startedAt && <p className="text-xs text-muted">{fmt(t.teacher.schedule.link.startedBy, { time: formatTime(s.startedAt, locale), name: s.startedByName ?? "?" })}</p>}
              </TD>
              <TD className="whitespace-nowrap">
                {s.status === "cancelled" ? (
                  <span className="text-muted">—</span>
                ) : (
                  <Link href={withLocale(locale, `/teacher/schedule/${s.id}`)} className="font-medium text-ink underline-offset-2 hover:underline">
                    {s.attendance.marked > 0 ? fmt(t.teacher.schedule.attendance.of, { present: s.attendance.present, total: s.attendance.total }) : t.teacher.schedule.attendance.open}
                  </Link>
                )}
              </TD>
              <TD className="whitespace-nowrap">
                {s.status === "cancelled" ? (
                  <span className="text-muted">—</span>
                ) : (
                  <Link href={withLocale(locale, `/teacher/schedule/${s.id}`)} className="font-medium text-ink underline-offset-2 hover:underline">
                    {s.check ? (s.check.status === "draft" ? t.check.calendar.draft : `${s.check.finished}/${s.check.enrolled}${s.check.average !== null ? ` · ${s.check.average}%` : ""}`) : t.check.table.add}
                  </Link>
                )}
              </TD>
              <TD>
                <StatusBadge status={s.status} locale={locale} />
              </TD>
              <TD className="text-end">
                {(s.status === "scheduled" || s.status === "live") && (
                  <span className="inline-flex flex-wrap items-center justify-end gap-1">
                    <SessionLinkModal id={s.id} current={s.meetingUrl ?? ""} />
                    {s.status === "scheduled" && <CancelSessionButton id={s.id} />}
                  </span>
                )}
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}

export function AssignmentsTable({ assignments, locale }: { assignments: Assignments; locale: Locale }) {
  const t = getDictionary(locale);
  const tt = t.teacher.assignments.table;
  return (
    <TableShell>
      <Table>
        <THead>
          <tr>
            <TH>{tt.assignment}</TH>
            <TH>{tt.due}</TH>
            <TH>{tt.submissions}</TH>
            <TH>{tt.graded}</TH>
            <TH>{t.homework.review.toReview}</TH>
            <TH>{tt.status}</TH>
            <TH>
              <span className="sr-only">{tt.actions}</span>
            </TH>
          </tr>
        </THead>
        <tbody>
          {assignments.length === 0 && <TableEmpty colSpan={6}>{t.teacher.assignments.empty}</TableEmpty>}
          {assignments.map((a) => (
            <TR key={a.id}>
              <TD>
                <p className="font-semibold text-ink">{a.title}</p>
                <p className="text-xs text-muted">{a.courseTitle}</p>
              </TD>
              <TD className="whitespace-nowrap">{formatDateTime(a.dueAt, locale)}</TD>
              <TD className="tabular-nums">{a.submissions}</TD>
              <TD className="tabular-nums">
                {a.graded}/{a.submissions}
              </TD>
              <TD className="tabular-nums">{a.toReview > 0 ? <Badge tone="warn">{a.toReview}</Badge> : 0}</TD>
              <TD>
                <StatusBadge status={a.status} locale={locale} />
              </TD>
              <TD className="text-end">
                <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                  <ButtonLink href={withLocale(locale, `/teacher/assignments/${a.id}`)} size="sm" variant="soft">
                    {t.homework.review.open}
                  </ButtonLink>
                  {a.status === "open" && <CloseAssignmentButton id={a.id} />}
                </span>
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
