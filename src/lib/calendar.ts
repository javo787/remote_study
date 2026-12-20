import { addDays, isValidKey, keyToDate, zoned } from "@/lib/date";

/**
 * The calendar's rules, away from React and the database so they can be tested on their own: what the URL may ask for,
 * which day an event belongs to, how overlapping events share a column, what state an event is in, where it links to.
 */

export type CalendarViewMode = "week" | "month";

export interface CalendarParams {
  view: CalendarViewMode;
  /** Any day inside the period shown (YYYY-MM-DD, in the app's time zone). */
  anchor: string;
  /** Show one course only. */
  course?: string;
}

/** A date further than this from today is a typo or a probe, not a plan: fall back to today. */
export const MAX_DAYS_FROM_TODAY = 3650;

const dayDiff = (a: string, b: string) => Math.round((keyToDate(a).getTime() - keyToDate(b).getTime()) / 86_400_000);

/** Everything in the address bar is untrusted: anything unexpected becomes the default instead of an error page. */
export function parseCalendarParams(searchParams: Record<string, string | undefined>, today: string): CalendarParams {
  const view: CalendarViewMode = searchParams.view === "month" ? "month" : "week";
  const date = searchParams.date;
  const anchor = isValidKey(date) && Math.abs(dayDiff(date, today)) <= MAX_DAYS_FROM_TODAY ? date : today;
  const course = searchParams.course && /^[\w-]{1,64}$/.test(searchParams.course) ? searchParams.course : undefined;
  return { view, anchor, ...(course ? { course } : {}) };
}

/** The shape of a calendar event as far as these rules care (the DTO from the server satisfies it). */
export interface EventLike {
  id: string;
  kind: "session" | "assignment" | "lesson";
  courseId: string;
  /** ISO instant: start of a session, deadline of an assignment, finish of a lesson. */
  at: string;
  durationMin?: number;
  /** For a session: scheduled | live | ended | cancelled. For an assignment: open | closed. */
  status?: string;
  /** Students only: where their own work stands. */
  work?: "assigned" | "missing" | "submitted" | "graded" | "returned";
}

export function groupByDay<T extends Pick<EventLike, "at">>(events: readonly T[]): Array<{ key: string; events: T[] }> {
  const days = new Map<string, T[]>();
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    const key = zoned(new Date(e.at)).key;
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => ({ key, events: list }));
}

/** "Today" and "tomorrow" read better than a date as a heading. */
export const dayWord = (key: string, today: string): "today" | "tomorrow" | null => (key === today ? "today" : key === addDays(today, 1) ? "tomorrow" : null);

export type EventState = "live" | "upcoming" | "past" | "done" | "overdue" | "redo" | "open";

const MIN = 60_000;

/**
 * What a reader needs to know at a glance. A session is "live" from its start to its end (or while the mentor's broadcast
 * is on, up to an hour of overrun), "past" afterwards. A deadline is "done" once handed in, "redo" when sent back,
 * "overdue" when late and still open, otherwise "open". A finished lesson is always "past".
 */
export function eventState(e: EventLike, now: number): EventState {
  const at = Date.parse(e.at);
  if (e.kind === "lesson") return "past";
  if (e.kind === "session") {
    const end = at + (e.durationMin ?? 60) * MIN;
    if (e.status === "ended" || now >= end + (e.status === "live" ? 60 * MIN : 0)) return "past";
    return now >= at ? "live" : "upcoming";
  }
  if (e.work === "submitted" || e.work === "graded") return "done";
  if (e.work === "returned") return "redo";
  if (now > at) return e.status === "closed" && e.work === undefined ? "past" : "overdue";
  return "open";
}

/** Where a click on an event goes. A student opens their own work; a teacher opens the register or the review. */
export function eventPath(e: Pick<EventLike, "id" | "kind" | "courseId">, area: "student" | "teacher"): string {
  if (area === "student") return e.kind === "assignment" ? `/dashboard/assignments/${e.id}` : `/dashboard/courses/${e.courseId}`;
  if (e.kind === "assignment") return `/teacher/assignments/${e.id}`;
  if (e.kind === "session") return `/teacher/schedule/${e.id}`;
  return `/teacher/courses/${e.courseId}`;
}

export interface PlacedEvent<T> {
  event: T;
  /** Pixels from the top of the grid. */
  top: number;
  height: number;
  lane: number;
  lanes: number;
}

export interface GridSpec {
  firstHour: number;
  /** The last visible row starts at this hour. */
  lastHour: number;
  /** Pixels per hour. */
  row: number;
}

/**
 * One day's timed events, side by side where they overlap. Events outside the visible hours are pinned to the edge
 * instead of disappearing, and nothing is thinner than half an hour so a short event can still be read and tapped.
 */
export function layoutDay<T extends Pick<EventLike, "at" | "durationMin">>(events: readonly T[], grid: GridSpec): Array<PlacedEvent<T>> {
  const items = events
    .map((event) => {
      const z = zoned(new Date(event.at));
      const start = Math.min(Math.max(z.hour * 60 + z.minute, grid.firstHour * 60), (grid.lastHour + 1) * 60 - 30);
      return { event, start, end: start + Math.max(event.durationMin ?? 30, 30) };
    })
    .sort((a, b) => a.start - b.start);

  const out: Array<PlacedEvent<T>> = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;
  const flush = () => {
    const laneEnds: number[] = [];
    const laneOf = new Map<(typeof items)[number], number>();
    for (const it of cluster) {
      let lane = laneEnds.findIndex((end) => end <= it.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = it.end;
      laneOf.set(it, lane);
    }
    for (const it of cluster) {
      out.push({ event: it.event, top: ((it.start - grid.firstHour * 60) / 60) * grid.row, height: Math.max(((it.end - it.start) / 60) * grid.row - 3, 26), lane: laneOf.get(it) ?? 0, lanes: laneEnds.length });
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
