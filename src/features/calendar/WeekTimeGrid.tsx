import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { formatHourLabel, formatKey, formatTime, todayKey, zoned } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";
import { CheckMark, checkLabel } from "./CheckMark";
import { EVENT_STYLE, EventIcon } from "./EventChip";

const FIRST_HOUR = 7;
const LAST_HOUR = 21; // last visible row starts at 21:00
const ROW = 56; // px per hour

interface Placed {
  event: CalendarEventDto;
  top: number;
  height: number;
  lane: number;
  lanes: number;
}

/** Lay one day's events into side-by-side lanes so overlapping events stay readable. */
function place(events: CalendarEventDto[]): Placed[] {
  const items = events
    .map((event) => {
      const z = zoned(new Date(event.at));
      const startMin = Math.min(Math.max(z.hour * 60 + z.minute, FIRST_HOUR * 60), (LAST_HOUR + 1) * 60 - 30);
      const dur = Math.max(event.durationMin ?? 30, 30);
      return { event, start: startMin, end: startMin + dur };
    })
    .sort((a, b) => a.start - b.start);

  const out: Placed[] = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;
  const flush = () => {
    const laneEnds: number[] = [];
    const lanesOf = new Map<(typeof items)[number], number>();
    for (const it of cluster) {
      let lane = laneEnds.findIndex((end) => end <= it.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = it.end;
      lanesOf.set(it, lane);
    }
    for (const it of cluster) {
      out.push({
        event: it.event,
        top: ((it.start - FIRST_HOUR * 60) / 60) * ROW,
        height: Math.max(((it.end - it.start) / 60) * ROW - 3, 26),
        lane: lanesOf.get(it) ?? 0,
        lanes: laneEnds.length,
      });
    }
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.start >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  if (cluster.length) flush();
  return out;
}

export function WeekTimeGrid({
  keys,
  events,
  locale,
  eventHref,
}: {
  keys: string[];
  events: CalendarEventDto[];
  locale: Locale;
  eventHref: (e: CalendarEventDto) => string | null;
}) {
  const t = getDictionary(locale);
  const today = todayKey();
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const byDay = new Map<string, CalendarEventDto[]>();
  for (const e of events) {
    const k = zoned(new Date(e.at)).key;
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const now = zoned(new Date());
  const nowTop = ((now.hour * 60 + now.minute - FIRST_HOUR * 60) / 60) * ROW;

  return (
    <div className="scroll-thin overflow-x-auto">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-line/70">
          <div />
          {keys.map((k) => (
            <div key={k} className="px-2 py-3 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{formatKey(k, locale, { weekday: "short" })}</p>
              <p className={cn("mx-auto mt-1 inline-flex size-8 items-center justify-center rounded-full text-sm font-semibold", k === today ? "bg-brand text-[var(--on-primary)]" : "text-ink")}>
                {formatKey(k, locale, { day: "numeric" })}
              </p>
            </div>
          ))}
        </div>

        <div className="relative grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]" style={{ height: hours.length * ROW }}>
          <div className="relative">
            {hours.map((h, i) => (
              <span key={h} className="absolute end-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: i * ROW, display: i === 0 ? "none" : undefined }}>
                {formatHourLabel(h, locale)}
              </span>
            ))}
          </div>
          {keys.map((k) => {
            const placed = place(byDay.get(k) ?? []);
            return (
              <div key={k} className={cn("relative border-s border-line/60", k === today && "bg-brand/[0.04]")}>
                {hours.map((h, i) => (
                  <div key={h} className="absolute inset-x-0 border-t border-line/50" style={{ top: i * ROW }} />
                ))}
                {k === today && nowTop >= 0 && nowTop <= hours.length * ROW && (
                  <div className="absolute inset-x-0 z-20 flex items-center" style={{ top: nowTop }} aria-hidden="true">
                    <span className="-ms-1 size-2 rounded-full bg-[var(--bad)]" />
                    <span className="h-px flex-1 bg-[var(--bad)]" />
                  </div>
                )}
                {placed.map((p) => {
                  const href = eventHref(p.event);
                  const style = { top: p.top + 1, height: p.height, insetInlineStart: `${(p.lane / p.lanes) * 100}%`, width: `calc(${100 / p.lanes}% - 3px)` };
                  const cls = cn("absolute z-10 overflow-hidden rounded-lg border-s-4 px-2 py-1 text-[11px] leading-tight shadow-sm transition hover:z-30 hover:brightness-95", EVENT_STYLE[p.event.kind]);
                  const body = (
                    <>
                      <span className="flex items-center gap-1 font-semibold">
                        <EventIcon kind={p.event.kind} className="size-3" />
                        <span className="truncate">{p.event.title}</span>
                        {p.event.check && <CheckMark check={p.event.check} locale={locale} className="ms-auto size-3 shrink-0" />}
                      </span>
                      <span className="block truncate opacity-80">
                        {formatTime(p.event.at, locale)}
                        {p.event.kind === "assignment" ? ` · ${t.calendar.assignmentDue}` : ""}
                      </span>
                    </>
                  );
                  return href ? (
                    <Link key={p.event.id} href={href} className={cls} style={style} title={`${p.event.title} — ${p.event.courseTitle}${p.event.check ? ` — ${checkLabel(p.event.check, locale)}` : ""}`}>
                      {body}
                    </Link>
                  ) : (
                    <div key={p.event.id} className={cls} style={style} title={`${p.event.title} — ${p.event.courseTitle}${p.event.check ? ` — ${checkLabel(p.event.check, locale)}` : ""}`}>
                      {body}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
