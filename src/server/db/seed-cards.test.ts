import { describe, expect, it } from "vitest";
import { studyDay } from "@/lib/srs/day";
import { streakOf, type DayTotals } from "@/lib/srs/streak";
import { SRS } from "@/lib/srs/types";
import { demoCards } from "./seed-cards";

const enrolled = (ids: string[]) => ids.map((studentId, i) => ({ id: `e${i}`, courseId: "c-uiux-masterclass", studentId, lessonsDone: 0, enrolledAt: "2026-01-01T00:00:00Z" }));
const CLASS = ["u-student", "u-s1", "u-s2", "u-s3", "u-s4", "u-s5", "u-s6"];
/** 14:30 in Dushanbe, on a Wednesday. */
const NOW = new Date("2026-12-16T09:30:00Z");
const seed = { enrollments: enrolled(CLASS), courses: [] };

describe("the demo flashcards", () => {
  const demo = demoCards(seed, NOW);

  it("has the decks the demo accounts need: published and draft, flip and typed, a teacher's and a mentor's", () => {
    expect(demo.decks.map((d) => [d.id, d.status, d.answerMode, d.createdBy])).toEqual([
      ["d-ux-terms", "published", "flip", "u-teacher"],
      ["d-design-words", "published", "type", "u-teacher"],
      ["d-prototyping", "draft", "flip", "u-teacher"],
      ["d-js-basics", "published", "flip", "u-mentor"],
    ]);
    for (const deck of demo.decks) {
      expect(demo.cards.filter((c) => c.deckId === deck.id)).toHaveLength(deck.cardCount);
      expect(deck.publishedAt !== undefined).toBe(deck.status === "published");
    }
  });

  it("numbers the cards in the order they are introduced and keeps every id unique", () => {
    expect(new Set(demo.cards.map((c) => c.id)).size).toBe(demo.cards.length);
    for (const deck of demo.decks) {
      expect(demo.cards.filter((c) => c.deckId === deck.id).map((c) => c.position)).toEqual(Array.from({ length: deck.cardCount }, (_, i) => i + 1));
    }
  });

  it("is the same every time it is made", () => {
    expect(demoCards(seed, NOW)).toEqual(demo);
  });

  it("practises only published decks of the course, and only cards that exist", () => {
    const published = new Set(demo.decks.filter((d) => d.status === "published" && d.courseId === "c-uiux-masterclass").map((d) => d.id));
    const cardIds = new Map(demo.cards.map((c) => [c.id, c.deckId]));
    expect(demo.cardStates.length).toBeGreaterThan(30);
    for (const state of demo.cardStates) {
      expect(published.has(state.deckId)).toBe(true);
      expect(cardIds.get(state.cardId)).toBe(state.deckId);
      expect(state.id).toBe(`${state.studentId}:${state.cardId}`);
      expect(Number.isFinite(Date.parse(state.due))).toBe(true);
      expect(state.reps).toBeGreaterThan(0);
    }
    expect(new Set(demo.cardStates.map((s) => s.id)).size).toBe(demo.cardStates.length);
  });

  it("keeps each day's numbers possible: within the daily limits, never in the future, with the answers adding up", () => {
    const today = studyDay(NOW);
    expect(new Set(demo.studyDays.map((d) => d.id)).size).toBe(demo.studyDays.length);
    for (const day of demo.studyDays) {
      expect(day.day <= today).toBe(true);
      expect(Date.parse(day.firstAt)).toBeLessThanOrEqual(Date.parse(day.lastAt));
      expect(Date.parse(day.lastAt)).toBeLessThanOrEqual(+NOW);
      const answers = day.learns + day.reviews;
      expect(day.newCards).toBeLessThanOrEqual(10);
      expect(day.newCards).toBeLessThanOrEqual(day.learns);
      expect(day.again).toBeLessThanOrEqual(answers);
      expect(day.rushed).toBeLessThanOrEqual(answers);
      expect(day.ms).toBeGreaterThan(0);
    }
  });

  const totalsOf = (studentId: string) => {
    const days = new Map<string, DayTotals>();
    for (const d of demo.studyDays.filter((row) => row.studentId === studentId)) {
      const t = days.get(d.day) ?? { answers: 0, cleared: false };
      days.set(d.day, { answers: t.answers + d.learns + d.reviews - d.rushed, cleared: t.cleared || d.cleared });
    }
    return days;
  };

  it("gives the demo student a streak of five days and an unfinished today, so the first screen has something to say", () => {
    const streak = streakOf(totalsOf("u-student"), studyDay(NOW));
    expect(streak).toEqual({ days: 5, todayCounts: false });
  });

  it("shows the teacher every kind of student: one who finished today, one who stopped half way, one who rushed, one who gave up, one who never started", () => {
    const today = studyDay(NOW);
    const answersToday = (id: string) => demo.studyDays.filter((d) => d.studentId === id && d.day === today).reduce((n, d) => n + d.learns + d.reviews, 0);
    expect(streakOf(totalsOf("u-s1"), today).days).toBeGreaterThanOrEqual(6);
    expect(streakOf(totalsOf("u-s1"), today).todayCounts).toBe(true);
    // Left in the middle of the session: answered a few cards, did not clear the queue.
    expect(answersToday("u-s3")).toBe(6);
    expect(demo.studyDays.filter((d) => d.studentId === "u-s3" && d.day === today).some((d) => d.cleared)).toBe(false);
    // Taps through: a large share of the answers was given too fast to read.
    const rushed = demo.studyDays.filter((d) => d.studentId === "u-s3");
    expect(rushed.reduce((n, d) => n + d.rushed, 0) / rushed.reduce((n, d) => n + d.learns + d.reviews, 0)).toBeGreaterThan(0.2);
    // Gave up: studied, but not in the last week.
    const gaveUp = demo.studyDays.filter((d) => d.studentId === "u-s4");
    expect(gaveUp.length).toBeGreaterThan(0);
    expect(gaveUp.every((d) => d.day < studyDay(new Date(+NOW - 7 * 86_400_000)))).toBe(true);
    // Never started.
    expect(demo.studyDays.some((d) => d.studentId === "u-s6")).toBe(false);
    expect(SRS.streakMinAnswers).toBe(10);
  });

  it("copes with a class that is smaller than the plan, and with a seed made just after the study day began", () => {
    expect(() => demoCards({ enrollments: enrolled(["u-student"]), courses: [] }, NOW)).not.toThrow();
    const early = demoCards(seed, new Date("2026-12-16T00:10:00Z"));
    for (const day of early.studyDays) expect(Date.parse(day.lastAt)).toBeLessThanOrEqual(Date.parse("2026-12-16T00:10:00Z"));
  });
});
