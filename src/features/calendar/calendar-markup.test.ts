import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { monthGridKeys, weekKeys } from "@/lib/date";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";
import { AgendaList } from "./AgendaList";
import { CalendarToolbar } from "./CalendarToolbar";
import { CourseFilter } from "./CourseFilter";
import { MonthGrid } from "./MonthGrid";
import { UpcomingEvents } from "./UpcomingEvents";
import { WeekTimeGrid } from "./WeekTimeGrid";

const NOW = Date.parse("2026-12-17T10:00:00Z"); // 15:00 Thursday in Dushanbe
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const iso = (ms: number) => new Date(ms).toISOString();
const ev = (over: Partial<CalendarEventDto>): CalendarEventDto => ({ id: "e", kind: "session", title: "Maths", courseId: "c1", courseTitle: "ММТ", at: iso(NOW + 3_600_000), durationMin: 60, status: "scheduled", ...over });
const live = ev({ id: "live", title: "Live class", at: iso(NOW - 30 * 60_000), status: "live" });
const tomorrow = ev({ id: "next", title: "Tomorrow class", at: iso(NOW + 24 * 3_600_000) });
const open = ev({ id: "hw-open", kind: "assignment", title: "Essay", at: iso(NOW + 2 * 24 * 3_600_000), durationMin: undefined, work: "assigned", submitted: false, status: "open" });
const late = ev({ id: "hw-late", kind: "assignment", title: "Late work", at: iso(NOW - 24 * 3_600_000), durationMin: undefined, work: "missing", submitted: false, status: "open" });
const redo = ev({ id: "hw-redo", kind: "assignment", title: "Redo work", at: iso(NOW + 3 * 24 * 3_600_000), durationMin: undefined, work: "returned", submitted: false, status: "open" });
const done = ev({ id: "hw-done", kind: "assignment", title: "Done work", at: iso(NOW + 24 * 3_600_000), durationMin: undefined, work: "graded", submitted: true, status: "open" });
const lesson = ev({ id: "ll", kind: "lesson", title: "Finished lesson", at: iso(NOW - 2 * 3_600_000), durationMin: 30, status: undefined });
const sample = [live, tomorrow, open, late, redo, done, lesson];
const keys = weekKeys("2026-12-17");
const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

describe("the week as a list (the phone)", () => {
  const out = html(h(AgendaList, { keys, events: sample, locale: "en", area: "student", now: NOW }));

  it("names the days, with today and tomorrow in words", () => {
    expect(out).toContain("Today");
    expect(out).toContain("Tomorrow");
    expect(out).toContain('aria-current="date"'); // today's heading
    expect(out.indexOf("Late work")).toBeLessThan(out.indexOf("Live class")); // the 16th comes before the 17th
  });
  it("marks what is live, late, to redo and done, in words and not colour alone", () => {
    for (const word of ["Live now", "Overdue", "Redo", "Done"]) expect(out, word).toContain(word);
    expect(out).toContain("Due"); // deadlines read "Due 23:59", not a start time
  });
  it("links each event to where it is dealt with: the student's own work, or the course", () => {
    expect(out).toContain('href="/en/dashboard/assignments/hw-open"');
    expect(out).toContain('href="/en/dashboard/courses/c1"');
    expect(out).not.toContain("/teacher/");
  });
  it("gives every link a name a screen reader can read in full", () => {
    expect(out).toMatch(/aria-label="Live class, ММТ, [^"]*, Live now"/);
    expect(out).toMatch(/aria-label="Late work, ММТ, [^"]*, Overdue"/);
  });
  it("says so when the week is empty, and escapes what teachers type", () => {
    expect(html(h(AgendaList, { keys, events: [], locale: "en", area: "student", now: NOW }))).toContain("Nothing planned for this week.");
    const hostile = html(h(AgendaList, { keys, events: [ev({ id: "x", title: '<script>alert("x")</script>' })], locale: "en", area: "student", now: NOW }));
    expect(hostile).not.toContain("<script>");
    expect(hostile).toContain("&lt;script&gt;");
  });
  it("sends a teacher to the register and the review", () => {
    const t = html(h(AgendaList, { keys, events: [live, open], locale: "en", area: "teacher", now: NOW }));
    expect(t).toContain('href="/en/teacher/schedule/live"');
    expect(t).toContain('href="/en/teacher/assignments/hw-open"');
  });
});

describe("the week as a time grid (wide screens)", () => {
  it("is hidden on a phone, opens at the right place, and keeps deadlines out of the hour rows", () => {
    const out = html(h(WeekTimeGrid, { keys, events: sample, locale: "en", area: "student", now: NOW }));
    expect(out).toContain("hidden md:block");
    expect(out).toContain('id="week-scroll"');
    expect(out).toContain("Deadlines"); // the strip under the day names
    expect(out).toContain('href="/en/dashboard/assignments/hw-open"');
    expect(out).toContain('aria-current="date"');
  });
  it("shows no deadline strip in a week without deadlines", () => {
    expect(html(h(WeekTimeGrid, { keys, events: [live], locale: "en", area: "student", now: NOW }))).not.toContain("Deadlines");
  });
  it("folds a day with many deadlines into '+N more'", () => {
    const many = [1, 2, 3, 4].map((i) => ev({ id: `d${i}`, kind: "assignment", title: `Work ${i}`, at: iso(NOW + 3_600_000), durationMin: undefined, work: "assigned", status: "open" }));
    const out = html(h(WeekTimeGrid, { keys, events: many, locale: "en", area: "student", now: NOW }));
    expect(out).toContain("+2 more");
    expect(out).not.toContain("Work 4");
  });
});

describe("the month", () => {
  const month = monthGridKeys("2026-12-17");
  const out = html(h(MonthGrid, { keys: month, month: "2026-12-17", events: sample, locale: "en", area: "student", now: NOW, dayHref: (k) => `/cal?date=${k}#day-${k}` }));
  it("has a compact version for phones and a detailed one for wider screens", () => {
    expect(out).toContain("md:hidden");
    expect(out).toContain("hidden overflow-x-auto md:block");
  });
  it("makes every day a link with a full name and how many events it has", () => {
    expect(out).toContain('href="/cal?date=2026-12-17#day-2026-12-17"');
    expect(out).toMatch(/aria-label="Thursday, December 17, 2 events"/); // the class that is on now and the lesson finished earlier
    expect(out).toContain('aria-current="date"');
  });
  it("shows a deadline that has passed in red", () => {
    expect(out).toContain("bg-[var(--bad)]");
  });
});

describe("the toolbar, the filter and the upcoming list", () => {
  it("offers the course filter only when there is a choice, and marks the one chosen", () => {
    const labels = { all: "All courses", filter: "Show one course" };
    const one = html(h(CourseFilter, { courses: [{ id: "c1", title: "ММТ" }], hrefFor: () => "/x", labels }));
    expect(one).toBe("");
    const two = html(h(CourseFilter, { courses: [{ id: "c1", title: "ММТ" }, { id: "c2", title: "English" }], active: "c2", hrefFor: (id) => `/cal?course=${id ?? ""}`, labels }));
    expect(two).toContain("All courses");
    expect(two).toContain('href="/cal?course=c2"');
    expect(two.match(/aria-current="true"/g)).toHaveLength(1);
  });
  it("names the buttons and marks the view that is on", () => {
    const out = html(h(CalendarToolbar, { title: "Dec 14 – Dec 20", prevHref: "/p", nextHref: "/n", todayHref: "/t", views: [{ key: "week", label: "Week", href: "/w", active: true }, { key: "month", label: "Month", href: "/m", active: false }], labels: { prev: "Previous period", next: "Next period", today: "Today", views: "View" } }));
    expect(out).toContain('aria-label="Previous period"');
    expect(out).toContain('aria-label="Next period"');
    expect(out).toContain('aria-live="polite"');
    expect(out.match(/aria-current="true"/g)).toHaveLength(1);
  });
  it("offers a student the right button for work still to do, and a teacher none", () => {
    const student = html(h(UpcomingEvents, { events: [open, redo], locale: "en", area: "student", now: NOW }));
    expect(student).toContain("Hand in");
    expect(student).toContain("Hand in again"); // the sent-back one
    expect(html(h(UpcomingEvents, { events: [open], locale: "en", area: "teacher", now: NOW }))).not.toContain("Hand in");
    expect(html(h(UpcomingEvents, { events: [], locale: "en", area: "student", now: NOW }))).toContain("Nothing coming up");
  });
});
