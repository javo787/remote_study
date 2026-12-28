import { describe, expect, it } from "vitest";
import { SRS } from "./types";
import { cardsWeek, type StudyDayFacts } from "./week";

/** 14:30 in Dushanbe on a Sunday: the study day is 2026-12-20, and the week runs from 2026-12-14. */
const SUNDAY = new Date("2026-12-20T09:30:00Z");

const day = (over: Partial<StudyDayFacts> & Pick<StudyDayFacts, "day">): StudyDayFacts => ({ learns: 0, reviews: 0, rushed: 0, ms: 0, cleared: false, ...over });

describe("a week with flashcards, for the parents", () => {
  it("is empty when nothing was studied", () => {
    expect(cardsWeek([], SUNDAY)).toEqual({ days: 0, minutes: 0 });
  });

  it("counts the days that kept the streak, and the minutes of all of them", () => {
    const records = [
      day({ day: "2026-12-20", learns: 6, reviews: 6, ms: 5 * 60_000 }), // today: 12 answers
      day({ day: "2026-12-18", reviews: SRS.streakMinAnswers, ms: 4 * 60_000 }), // exactly enough
      day({ day: "2026-12-17", reviews: SRS.streakMinAnswers - 1, ms: 2 * 60_000 }), // one short: no day, but the minutes count
      day({ day: "2026-12-15", learns: 3, cleared: true, ms: 60_000 }), // a small queue that was cleared
    ];
    expect(cardsWeek(records, SUNDAY)).toEqual({ days: 3, minutes: 12 });
  });

  it("adds up the decks of one day before asking whether it was enough", () => {
    const records = [day({ day: "2026-12-19", reviews: 6, ms: 60_000 }), day({ day: "2026-12-19", learns: 5, ms: 60_000 })];
    expect(cardsWeek(records, SUNDAY)).toEqual({ days: 1, minutes: 2 });
  });

  it("does not count answers that were tapped through without reading", () => {
    const records = [day({ day: "2026-12-19", reviews: 30, rushed: 25, ms: 30_000 })];
    expect(cardsWeek(records, SUNDAY)).toEqual({ days: 0, minutes: 1 });
    // More rushed answers than answers (cannot happen, but must not go negative and cancel another deck's work).
    expect(cardsWeek([day({ day: "2026-12-19", reviews: 2, rushed: 5 }), day({ day: "2026-12-19", reviews: 10 })], SUNDAY).days).toBe(1);
  });

  it("looks at the last seven study days only", () => {
    const records = [
      day({ day: "2026-12-13", reviews: 20, ms: 10 * 60_000 }), // eight days ago
      day({ day: "2026-12-14", reviews: 20, ms: 3 * 60_000 }), // the first day of the week
      day({ day: "2026-12-21", reviews: 20, ms: 7 * 60_000 }), // tomorrow cannot be in it
    ];
    expect(cardsWeek(records, SUNDAY)).toEqual({ days: 1, minutes: 3 });
  });

  it("goes by the study day, which ends at 05:00 in Dushanbe", () => {
    // 03:00 on Monday 21 December in Dushanbe is still Sunday's study day.
    const night = new Date("2026-12-20T22:00:00Z");
    expect(cardsWeek([day({ day: "2026-12-20", reviews: 12, ms: 60_000 })], night)).toEqual({ days: 1, minutes: 1 });
  });
});
