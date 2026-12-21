import { ClipboardCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE, type Tone } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { bandOf } from "@/lib/progress";
import type { AttendanceStatus } from "@/server/db/schema";
import { getSessionCheck } from "@/server/dal/checks.dal";
import { SESSION_OPEN_EARLY_MIN } from "@/server/dal/session-access";
import type { Locale } from "@/types";
import { AutoRefresh } from "./AutoRefresh";
import { CheckControls } from "./CheckControls";
import { CheckEditor } from "./CheckEditor";

export const BAND_TONE = { good: "ok", mid: "warn", low: "bad" } as const satisfies Record<string, Tone>;
const MARK_TONE = { present: "ok", late: "warn", excused: "info", absent: "bad" } as const satisfies Record<AttendanceStatus, Tone>;
const STATE_TONE = { notStarted: "neutral", inProgress: "info", finished: "ok", stopped: "bad" } as const satisfies Record<string, Tone>;

/**
 * The check after one lesson, on the lesson's own screen. The teacher writes the questions; the mentor opens the check
 * for the room and watches the class finish; both see who answered, how, and where the class went wrong.
 */
export async function SessionCheck({ sessionId, locale }: { sessionId: string; locale: Locale }) {
  const t = getDictionary(locale);
  const c = t.check;
  const marks = t.mentor.attendance;
  const dto = await getSessionCheck(sessionId);
  const { test, summary } = dto;
  const lockText = dto.locked === "tooEarly" ? fmt(c.locked.tooEarly, { n: SESSION_OPEN_EARLY_MIN }) : dto.locked ? c.locked[dto.locked] : null;
  const showResults = !!test && (test.status !== "draft" || summary.started > 0);

  return (
    <section aria-labelledby="check-title" className="mt-10 space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="check-title" className="flex items-center gap-2 text-lg font-bold text-ink">
          <ClipboardCheck className="size-5 text-brand-ink" aria-hidden="true" />
          {c.title}
        </h2>
        {test && (
          <Badge tone={STATUS_TONE[test.status] ?? "neutral"} dot>
            {c.status[test.status]}
          </Badge>
        )}
      </div>
      <p className="text-sm text-muted">{c.intro}</p>

      {!test &&
        (dto.locked === "cancelled" ? (
          <Alert tone="info">{c.locked.cancelled}</Alert>
        ) : dto.canEdit ? (
          <RimCard className="space-y-3">
            <p className="text-sm text-ink-2">{c.noneTeacher}</p>
            <CheckEditor sessionId={sessionId} initial="" />
          </RimCard>
        ) : (
          <RimCard>
            <p className="text-sm text-muted">{c.none}</p>
          </RimCard>
        ))}

      {test && (
        <RimCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-ink-2">{fmt(c.meta, { n: test.questions, min: test.timeLimitMin })}</p>
            {dto.canEdit && (
              <ButtonLink href={withLocale(locale, `/teacher/tests/${test.id}`)} size="sm" variant="soft">
                {c.allResults}
              </ButtonLink>
            )}
          </div>
          {lockText && <Alert tone="info">{lockText}</Alert>}
          <CheckControls sessionId={sessionId} status={test.status} blocked={dto.locked !== null} openMin={SESSION_OPEN_EARLY_MIN} />
          {dto.canEdit &&
            (test.started ? (
              <p className="text-xs text-muted">{c.started}</p>
            ) : (
              <details className="rounded-xl ring-1 ring-line">
                <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-ink">{c.edit}</summary>
                <div className="border-t border-line/70 p-4">
                  <CheckEditor sessionId={sessionId} initial={test.source ?? ""} />
                </div>
              </details>
            ))}
        </RimCard>
      )}

      {test && showResults && (
        <RimCard className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink" aria-live="polite">
              {fmt(c.summary, { finished: summary.finished, enrolled: summary.enrolled })}
              {summary.average !== null && <span className="font-medium text-muted"> · {fmt(c.average, { n: summary.average })}</span>}
            </p>
            <ProgressBar value={summary.enrolled ? (summary.finished / summary.enrolled) * 100 : 0} label={fmt(c.summary, { finished: summary.finished, enrolled: summary.enrolled })} />
          </div>

          <TableShell>
            <Table>
              <THead>
                <tr>
                  <TH>{c.student}</TH>
                  <TH>{c.attendance}</TH>
                  <TH>{c.result}</TH>
                </tr>
              </THead>
              <tbody>
                {dto.rows.map((r) => (
                  <TR key={r.studentId}>
                    <TD>
                      <span className="flex items-center gap-2.5">
                        <Avatar name={r.name} hue={r.hue} size="sm" />
                        <span className="font-medium text-ink">{r.name}</span>
                      </span>
                    </TD>
                    <TD>
                      {r.attendance ? (
                        <Badge tone={MARK_TONE[r.attendance]}>{marks[r.attendance]}</Badge>
                      ) : (
                        <span className="text-xs text-muted">{c.notMarked}</span>
                      )}
                    </TD>
                    <TD>
                      {r.state === "finished" && r.percent !== null ? (
                        <Badge tone={BAND_TONE[bandOf(r.percent)]}>{r.percent}%</Badge>
                      ) : (
                        <Badge tone={STATE_TONE[r.state]} dot>
                          {c.state[r.state]}
                        </Badge>
                      )}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </TableShell>

          {dto.hardest.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">{c.hardest}</h3>
              <ul className="space-y-2">
                {dto.hardest.map((q) => (
                  <li key={q.id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="line-clamp-2 text-ink-2">{q.text}</span>
                    <Badge tone={BAND_TONE[bandOf(q.correct)]}>{fmt(c.correctRate, { n: q.correct })}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {test.status === "published" && <p className="text-xs text-muted">{c.updates}</p>}
        </RimCard>
      )}
      <AutoRefresh active={test?.status === "published"} />
    </section>
  );
}
