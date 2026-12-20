import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { bandOf, type Trend } from "@/lib/progress";
import { getCourseCheckProgress, type ProgressCell } from "@/server/dal/checks.dal";
import type { Locale } from "@/types";
import { BAND_TONE } from "./SessionCheck";

const TREND_ICON = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;
const TREND_COLOR: Record<Trend, string> = { up: "text-[var(--st-ok-fg)]", down: "text-[var(--st-bad-fg)]", flat: "text-muted" };

/** The class on one page: each student against the latest checks, with an average and where they are heading. */
export async function CheckProgress({ courseId, locale }: { courseId: string; locale: Locale }) {
  const p = getDictionary(locale).check.progress;
  const data = await getCourseCheckProgress(courseId);

  const cell = (c: ProgressCell) => {
    if (c.percent !== null) return <Badge tone={BAND_TONE[bandOf(c.percent)]}>{c.percent}%</Badge>;
    if (c.state === "inProgress") return <span className="text-muted">…</span>;
    if (c.attendance === "absent") return <span className="text-xs text-muted">{p.absent}</span>;
    if (c.attendance === "present" || c.attendance === "late") return <span className="text-xs font-medium text-[var(--st-bad-fg)]">{p.notTaken}</span>;
    return <span className="text-muted">—</span>;
  };

  return (
    <section aria-labelledby="check-progress-title" className="mt-10 space-y-3">
      <div>
        <h2 id="check-progress-title" className="text-lg font-bold text-ink">
          {p.title}
        </h2>
        <p className="text-sm text-muted">{p.subtitle}</p>
      </div>
      {data.checks.length === 0 ? (
        <RimCard>
          <p className="text-sm text-muted">{p.empty}</p>
        </RimCard>
      ) : (
        <>
          <TableShell>
            <Table>
              <THead>
                <tr>
                  <TH>{p.student}</TH>
                  {data.checks.map((c) => (
                    <TH key={c.sessionId} className="whitespace-nowrap">
                      <Link href={withLocale(locale, `/teacher/schedule/${c.sessionId}`)} title={c.title} className="hover:underline">
                        {formatDate(c.startsAt, locale, { month: "short", day: "numeric" })}
                      </Link>
                    </TH>
                  ))}
                  <TH>{p.average}</TH>
                  <TH />
                </tr>
              </THead>
              <tbody>
                {data.students.map((s) => {
                  const Icon = s.trend ? TREND_ICON[s.trend] : null;
                  return (
                    <TR key={s.id}>
                      <TD>
                        <span className="flex items-center gap-2.5">
                          <Avatar name={s.name} hue={s.hue} size="sm" />
                          <span className="font-medium text-ink">{s.name}</span>
                          {s.skipped > 0 && (
                            <span title={p.skippedHint}>
                              <Badge tone="warn">{fmt(p.skipped, { n: s.skipped })}</Badge>
                            </span>
                          )}
                        </span>
                      </TD>
                      {s.cells.map((c, i) => (
                        <TD key={data.checks[i]!.sessionId}>{cell(c)}</TD>
                      ))}
                      <TD>{s.average !== null ? <Badge tone={BAND_TONE[bandOf(s.average)]}>{s.average}%</Badge> : <span className="text-muted">—</span>}</TD>
                      <TD className="whitespace-nowrap">
                        {Icon && s.trend ? (
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold ${TREND_COLOR[s.trend]}`}>
                            <Icon className="size-4" aria-hidden="true" />
                            {p.trend[s.trend]}
                          </span>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
                <TR>
                  <TD className="font-semibold text-ink">{p.classRow}</TD>
                  {data.checks.map((c) => (
                    <TD key={c.sessionId}>
                      {c.average !== null ? <Badge tone={BAND_TONE[bandOf(c.average)]}>{c.average}%</Badge> : <span className="text-muted">—</span>}
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {c.finished}/{c.enrolled}
                      </span>
                    </TD>
                  ))}
                  <TD />
                  <TD />
                </TR>
              </tbody>
            </Table>
          </TableShell>
          <p className="text-xs text-muted">{p.legend}</p>
        </>
      )}
    </section>
  );
}
