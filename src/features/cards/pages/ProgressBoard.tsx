import { Flame } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { fmt, getDictionary } from "@/lib/i18n";
import { recentStudyDays } from "@/lib/srs/day";
import type { TodayStatus } from "@/lib/srs/tally";
import type { ProgressRow, ProgressSummary } from "@/server/dal/progress.dal";
import type { Locale } from "@/types";
import { dayLabel, WeekStrip } from "../WeekStrip";
import { StatTile } from "./shared";

const STATUS_TONE: Record<TodayStatus, Tone> = { done: "ok", started: "info", idle: "warn", none: "neutral" };

/** From this share of hurried answers on, the board points it out. */
const RUSHED_WARN = 25;
const RUSHED_BAD = 40;
const ACCURACY_WARN = 60;

export function SummaryTiles({ summary, locale }: { summary: ProgressSummary; locale: Locale }) {
  const p = getDictionary(locale).cards.progress.summary;
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <StatTile label={p.students} value={summary.students} />
      <StatTile label={p.done} value={summary.done} tone="ok" />
      <StatTile label={p.started} value={summary.started} tone="info" />
      <StatTile label={p.idle} value={summary.idle} tone={summary.idle > 0 ? "warn" : "neutral"} />
      <StatTile label={p.none} value={summary.none} />
    </div>
  );
}

const percent = (value: number | null) => (value === null ? "–" : `${value}%`);

/** Who studied today, how long their streak is and whether the answers look like work. */
export function ProgressBoard({ rows, locale }: { rows: readonly ProgressRow[]; locale: Locale }) {
  const p = getDictionary(locale).cards.progress;
  const days = recentStudyDays(7);

  return (
    <>
      <TableShell>
        <Table className="min-w-[860px]">
          <THead>
            <tr>
              <TH>{p.table.student}</TH>
              <TH>{p.table.today}</TH>
              <TH className="text-center">{p.table.streak}</TH>
              <TH>{p.table.week}</TH>
              <TH className="text-center">{p.table.accuracy}</TH>
              <TH className="text-center">{p.table.rushed}</TH>
              <TH className="text-center">{p.table.mastered}</TH>
              <TH className="text-center">{p.table.minutes}</TH>
              <TH>{p.table.last}</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((row) => (
              <TR key={row.studentId}>
                <TD>
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={row.name} hue={row.hue} size="md" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{row.name}</p>
                      {row.email && <p className="truncate text-xs text-muted">{row.email}</p>}
                    </div>
                  </div>
                </TD>
                <TD>
                  <Badge tone={STATUS_TONE[row.status]} dot>
                    {p.status[row.status]}
                  </Badge>
                  {(row.left > 0 || row.answersToday > 0) && (
                    <p className="mt-1 text-xs text-muted">{[row.left > 0 ? fmt(p.left, { n: row.left }) : "", row.answersToday > 0 ? fmt(p.answers, { n: row.answersToday }) : ""].filter(Boolean).join(" · ")}</p>
                  )}
                </TD>
                <TD className="whitespace-nowrap text-center tabular-nums">
                  {row.streak > 0 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <Flame className="size-4 text-brand" aria-hidden="true" />
                      {row.streak}
                      {row.streakCapped ? "+" : ""}
                    </span>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </TD>
                <TD>
                  <WeekStrip days={row.week.map((d, i) => ({ day: days[i] ?? String(i), ...d }))} locale={locale} labels={{ counted: p.dayKept, missed: p.dayMissed }} />
                </TD>
                <TD className="text-center tabular-nums">
                  {row.accuracy !== null && row.accuracy < ACCURACY_WARN ? <Badge tone="warn">{percent(row.accuracy)}</Badge> : percent(row.accuracy)}
                </TD>
                <TD className="text-center tabular-nums">
                  {row.rushed !== null && row.rushed >= RUSHED_WARN ? <Badge tone={row.rushed >= RUSHED_BAD ? "bad" : "warn"}>{percent(row.rushed)}</Badge> : percent(row.rushed)}
                </TD>
                <TD className="whitespace-nowrap text-center tabular-nums">{row.cards > 0 ? `${row.mastered}/${row.cards}` : "–"}</TD>
                <TD className="text-center tabular-nums">{row.minutes || "–"}</TD>
                <TD className="whitespace-nowrap">{row.lastStudiedDay ? dayLabel(row.lastStudiedDay, locale) : <span className="text-muted">{p.never}</span>}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </TableShell>
      <dl className="mt-3 space-y-1 text-xs text-muted">
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-semibold text-ink-2">{p.table.streak}:</dt>
          <dd>{p.streakHint}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-semibold text-ink-2">{p.table.accuracy}:</dt>
          <dd>{p.accuracyHint}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-semibold text-ink-2">{p.table.rushed}:</dt>
          <dd>{p.rushedHint}</dd>
        </div>
      </dl>
    </>
  );
}
