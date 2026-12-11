import { describe, expect, it } from "vitest";
import { layoutAttempt, outcome, scoreAttempt, toQuestions } from "./engine";
import { parseImport } from "./import";

const questions = toQuestions(parseImport("?open one\n\n?a\n+1\n-2\n\n?b\n-1\n+2\n\n?c\n+1\n-2\n"));
/** A repeatable stand-in for Math.random. */
const seeded = () => {
  let x = 7;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
};

describe("layoutAttempt", () => {
  it("puts open questions last and keeps the written order when nothing is shuffled", () => {
    const items = layoutAttempt(questions, { shuffleQuestions: false, shuffleOptions: false });
    expect(items.map((i) => i.q)).toEqual(["q2", "q3", "q4", "q1"]);
    expect(items[0]!.o).toEqual([0, 1]);
  });

  it("gives each student only the asked number of questions, each with all its options", () => {
    const items = layoutAttempt(questions, { shuffleQuestions: true, shuffleOptions: true, perAttempt: 2 }, seeded());
    expect(items).toHaveLength(2);
    expect(new Set(items.map((i) => i.q)).size).toBe(2);
    for (const item of items) expect([...item.o].sort()).toEqual(questions.find((q) => q.id === item.q)!.options.map((_, i) => i));
  });
});

describe("scoreAttempt", () => {
  const items = layoutAttempt(questions, { shuffleQuestions: false, shuffleOptions: false });

  it("waits for the teacher only when an open answer has text", () => {
    const blank = scoreAttempt(questions, { items, answers: { q2: 0, q3: 0 }, texts: { q1: "   " }, grades: {} });
    expect(blank).toMatchObject({ autoScore: 1, score: 1, total: 4, pending: false, grades: { q1: { points: 0 } } });
    const written = scoreAttempt(questions, { items, answers: { q2: 0 }, texts: { q1: "text" }, grades: {} });
    expect(written).toMatchObject({ pending: true });
    expect(outcome(written, 50)).toEqual({ percent: null, passed: null });
  });

  it("adds the teacher's points and applies the pass mark", () => {
    const s = scoreAttempt(questions, { items, answers: { q2: 0, q3: 1 }, texts: { q1: "text" }, grades: { q1: { points: 0.5 } } });
    expect(s.score).toBe(2.5);
    expect(outcome(s, 60)).toEqual({ percent: 63, passed: true });
    expect(outcome(s)).toEqual({ percent: 63, passed: null });
  });
});
