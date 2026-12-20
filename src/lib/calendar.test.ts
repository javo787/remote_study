import { describe, expect, it } from "vitest";
import { eventPath, eventState, groupByDay, layoutDay, parseCalendarParams, dayWord, type EventLike } from "./calendar";

const T = "2026-12-17";
const at = (hhmm: string, day = T) => `${day}T${hhmm}:00+05:00`; // the app's time zone is UTC+5
const ev = (over: Partial<EventLike>): EventLike => ({ id: "e", kind: "session", courseId: "c", at: at("10:00"), durationMin: 60, ...over });
const GRID = { firstHour: 7, lastHour: 21, row: 56 };

describe("what the address bar may ask for", () => {
  it("falls back to this week and today for anything odd", () => {
    expect(parseCalendarParams({}, T)).toEqual({ view: "week", anchor: T });
    expect(parseCalendarParams({ view: "year", date: "tomorrow" }, T)).toEqual({ view: "week", anchor: T });
    expect(parseCalendarParams({ view: "month", date: "2027-02-30" }, T)).toEqual({ view: "month", anchor: T }); // not a real day
    expect(parseCalendarParams({ date: "9999-12-31" }, T).anchor).toBe(T); // a probe, not a plan
    expect(parseCalendarParams({ date: "1999-01-01" }, T).anchor).toBe(T);
  });
  it("keeps a sensible date and a well-formed course id", () => {
    expect(parseCalendarParams({ view: "month", date: "2026-11-05", course: "c_abc-1" }, T)).toEqual({ view: "month", anchor: "2026-11-05", course: "c_abc-1" });
    expect(parseCalendarParams({ course: "../../etc" }, T).course).toBeUndefined();
    expect(parseCalendarParams({ course: "x".repeat(65) }, T).course).toBeUndefined();
  });
});

describe("days", () => {
  it("puts an event on the day it happens in the app's time zone, not in UTC", () => {
    // 01:30 in Dushanbe on the 18th is still the 17th in UTC.
    const days = groupByDay([{ at: at("01:30", "2026-12-18") }, { at: at("23:30") }, { at: at("09:00") }]);
    expect(days.map((d) => [d.key, d.events.length])).toEqual([["2026-12-17", 2], ["2026-12-18", 1]]);
    expect(days[0]!.events.map((e) => e.at)).toEqual([at("09:00"), at("23:30")]); // in time order
  });
  it("calls the nearest days by name", () => {
    expect([dayWord(T, T), dayWord("2026-12-18", T), dayWord("2026-12-19", T)]).toEqual(["today", "tomorrow", null]);
  });
});

describe("the state of an event", () => {
  const now = Date.parse(at("10:30"));
  it("tells a live class from one that is coming and one that is over", () => {
    expect(eventState(ev({ at: at("10:00") }), now)).toBe("live");
    expect(eventState(ev({ at: at("11:00") }), now)).toBe("upcoming");
    expect(eventState(ev({ at: at("08:00") }), now)).toBe("past");
    expect(eventState(ev({ at: at("10:00"), status: "ended" }), now)).toBe("past");
    // A broadcast that overran is still on for up to an hour.
    expect(eventState(ev({ at: at("09:00"), status: "live" }), now)).toBe("live");
    expect(eventState(ev({ at: at("09:00") }), now)).toBe("past");
  });
  it("tells finished work from work still to do", () => {
    const due = (over: Partial<EventLike>) => ev({ kind: "assignment", at: at("23:59"), ...over });
    expect(eventState(due({}), now)).toBe("open");
    expect(eventState(due({ work: "assigned" }), now)).toBe("open");
    expect(eventState(due({ work: "submitted" }), now)).toBe("done");
    expect(eventState(due({ work: "graded", at: at("08:00") }), now)).toBe("done");
    expect(eventState(due({ work: "returned" }), now)).toBe("redo");
    expect(eventState(due({ at: at("08:00"), work: "missing" }), now)).toBe("overdue");
    expect(eventState(due({ at: at("08:00") }), now)).toBe("overdue"); // a teacher's view has no "work" and still sees a passed deadline
    expect(eventState(ev({ kind: "lesson" }), now)).toBe("past");
  });
});

describe("where a click goes", () => {
  it("opens the student's own work, or the teacher's register and review", () => {
    const e = { id: "x1", courseId: "c1" };
    expect(eventPath({ ...e, kind: "assignment" }, "student")).toBe("/dashboard/assignments/x1");
    expect(eventPath({ ...e, kind: "session" }, "student")).toBe("/dashboard/courses/c1");
    expect(eventPath({ ...e, kind: "lesson" }, "student")).toBe("/dashboard/courses/c1");
    expect(eventPath({ ...e, kind: "assignment" }, "teacher")).toBe("/teacher/assignments/x1");
    expect(eventPath({ ...e, kind: "session" }, "teacher")).toBe("/teacher/schedule/x1");
  });
});

describe("a day in the time grid", () => {
  it("puts overlapping events side by side and leaves the others full width", () => {
    const placed = layoutDay([ev({ id: "a", at: at("10:00"), durationMin: 90 }), ev({ id: "b", at: at("10:30"), durationMin: 60 }), ev({ id: "c", at: at("14:00") })], GRID);
    const by = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect([by.a!.lane, by.a!.lanes, by.b!.lane, by.b!.lanes]).toEqual([0, 2, 1, 2]);
    expect([by.c!.lane, by.c!.lanes]).toEqual([0, 1]);
    expect(by.a!.top).toBe(3 * 56); // 10:00 is three rows below 07:00
    expect(by.a!.height).toBe(1.5 * 56 - 3);
  });
  it("pins events outside the visible hours to the edge and never makes one too thin to tap", () => {
    const placed = layoutDay([ev({ id: "early", at: at("05:00") }), ev({ id: "late", at: at("23:30") }), ev({ id: "short", at: at("12:00"), durationMin: 5 })], GRID);
    const by = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect(by.early!.top).toBe(0);
    expect(by.late!.top).toBe(((21 * 60 + 30 - 7 * 60) / 60) * 56); // the last half hour
    expect(by.short!.height).toBeGreaterThanOrEqual(26);
  });
  it("shares a lane again once the earlier event is over", () => {
    const placed = layoutDay([ev({ id: "a", at: at("09:00"), durationMin: 60 }), ev({ id: "b", at: at("09:00"), durationMin: 30 }), ev({ id: "c", at: at("09:30"), durationMin: 30 })], GRID);
    const by = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect([by.b!.lane, by.c!.lane]).toEqual([1, 1]); // c starts when b ends, so it takes b's lane
  });
});
