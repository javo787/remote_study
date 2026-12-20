import { describe, expect, it } from "vitest";
import { canRetake, isMastered, layoutAttempt, mergeTopics, outcome, scoreAttempt, toQuestions, topicBreakdown, withoutMeta, type AttemptSummary } from "./engine";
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

describe("topics, mastery and retakes", () => {
  const tq = toQuestions(
    parseImport("Topic: Heart\n?h1\n+1\n-2\n\n?h2\n+1\n-2\n\nTopic: Lungs\n?l1\n+1\n-2\n\n?open lung\n+key\n\n?no topic here\n+1\n-2\n".replace("?no topic here", "Topic:\n?no topic here")),
  );
  const items = layoutAttempt(tq, { shuffleQuestions: false, shuffleOptions: false });

  it("counts right answers per topic in the order topics appear, leaves out questions without one", () => {
    const stats = topicBreakdown(tq, { items, answers: { q1: 0, q2: 1, q3: 0 }, grades: { q4: { points: 0.5 } } });
    expect(stats).toEqual([
      { topic: "Heart", correct: 1, total: 2, percent: 50 },
      { topic: "Lungs", correct: 1.5, total: 2, percent: 75 },
    ]);
  });

  it("does not count an open answer the teacher has not graded", () => {
    expect(topicBreakdown(tq, { items, answers: { q1: 0, q2: 0, q3: 1 }, grades: {} }).find((t) => t.topic === "Lungs")).toMatchObject({ correct: 0, total: 1 });
  });

  it("adds up several attempts, weakest topic first", () => {
    const a = topicBreakdown(tq, { items, answers: { q1: 0, q2: 0, q3: 0 }, grades: { q4: { points: 1 } } });
    const b = topicBreakdown(tq, { items, answers: { q1: 1, q2: 1, q3: 0 }, grades: { q4: { points: 0 } } });
    expect(mergeTopics([a, b]).map((t) => [t.topic, t.percent])).toEqual([["Heart", 50], ["Lungs", 75]]);
  });

  it("mastery needs a pass mark and a graded result that reaches it", () => {
    expect(isMastered(80, 80)).toBe(true);
    expect(isMastered(79, 80)).toBe(false);
    expect(isMastered(null, 80)).toBe(false);
    expect(isMastered(100, undefined)).toBe(false);
  });

  const done = (percent: number | null, extra: Partial<AttemptSummary> = {}): AttemptSummary => ({ status: "finished", flagged: false, pending: percent === null, percent, ...extra });
  const rule = { retakes: true, passingPercent: 80 };

  it("allows a retake only after a graded attempt below the mark", () => {
    expect(canRetake(rule, [done(50)])).toBe(true);
    expect(canRetake(rule, [done(50), done(60)])).toBe(true);
    expect(canRetake(rule, [done(90)])).toBe(false);
    expect(canRetake(rule, [done(90), done(40)])).toBe(false); // the best one counts
    expect(canRetake(rule, [done(null)])).toBe(false); // still waiting for the teacher
    expect(canRetake(rule, [{ ...done(30), status: "in_progress" }])).toBe(false);
    expect(canRetake(rule, [])).toBe(false); // the first attempt is not a retake
  });

  it("is off unless the test asks for it, has a pass mark and attempts are left", () => {
    expect(canRetake({ passingPercent: 80 }, [done(10)])).toBe(false);
    expect(canRetake({ retakes: true }, [done(10)])).toBe(false);
    expect(canRetake({ ...rule, maxAttempts: 2 }, [done(10)])).toBe(true);
    expect(canRetake({ ...rule, maxAttempts: 2 }, [done(10), done(20)])).toBe(false);
  });

  it("leaves an attempt stopped for violations to the teacher", () => {
    expect(canRetake(rule, [done(10, { flagged: true })])).toBe(false);
  });

  it("lets topic and explanation change after students started, nothing else", () => {
    const a = toQuestions(parseImport("Topic: A\n?q\n+1\n-2\nExplanation: because\n"));
    const b = toQuestions(parseImport("Topic: B\n?q\n+1\n-2\n"));
    const c = toQuestions(parseImport("?q\n+1\n-3\n"));
    expect(JSON.stringify(withoutMeta(a))).toBe(JSON.stringify(withoutMeta(b)));
    expect(JSON.stringify(withoutMeta(a))).not.toBe(JSON.stringify(withoutMeta(c)));
  });
});
