// The rules of a test as plain functions: what a student is shown, how it is scored, what the result is.
// Used only by the server for anything that matters — the browser never receives the right answers.

import type { ImportResult } from "./import";
import { LIMITS } from "./limits";

export type QuestionKind = "choice" | "open";

export interface TestQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  /** Empty for open questions. */
  options: string[];
  /** Index into `options`; -1 for open questions. */
  correct: number;
  /** The teacher's reference answer to an open question. */
  reference?: string;
  /** What the question is about ("Endocrine system"): the results are grouped by it. */
  topic?: string;
  /** Why the right answer is right. Secret as long as the right answers are: shown with them only. */
  explanation?: string;
}

/** One question of one attempt: `o[shown position]` = index into the question's `options`. */
export interface AttemptItem {
  q: string;
  o: number[];
}

export type OpenPoints = 0 | 0.5 | 1;

export interface OpenGrade {
  points: OpenPoints;
  comment?: string;
}

const metaOf = (q: { topic?: string; explanation?: string }) => ({ ...(q.topic ? { topic: q.topic } : {}), ...(q.explanation ? { explanation: q.explanation } : {}) });

export function toQuestions(parsed: ImportResult): TestQuestion[] {
  return parsed.questions.map((q, i) =>
    q.kind === "open"
      ? { id: `q${i + 1}`, kind: "open", text: q.text, options: [], correct: -1, ...(q.reference ? { reference: q.reference } : {}), ...metaOf(q) }
      : { id: `q${i + 1}`, kind: "choice", text: q.text, options: q.options, correct: q.correctOption, ...metaOf(q) },
  );
}

/** The questions as the attempts see them: topic and explanation can be edited later, nothing else can. */
export function withoutMeta(questions: readonly TestQuestion[]): Array<Omit<TestQuestion, "topic" | "explanation">> {
  return questions.map(({ topic: _topic, explanation: _explanation, ...rest }) => rest);
}

export function tooManyOptions(questions: readonly TestQuestion[]): boolean {
  return questions.some((q) => q.options.length > LIMITS.options);
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

export interface LayoutOptions {
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  /** Give each student only this many questions, picked at random. */
  perAttempt?: number;
}

/** Decides once, when an attempt starts, which questions the student gets and in what order. Open ones come last. */
export function layoutAttempt(questions: readonly TestQuestion[], opts: LayoutOptions, rand: () => number = Math.random): AttemptItem[] {
  let picked = [...questions];
  if (opts.perAttempt && opts.perAttempt < picked.length) {
    const keep = new Set(shuffle([...picked], rand).slice(0, opts.perAttempt).map((q) => q.id));
    picked = picked.filter((q) => keep.has(q.id));
  }
  const choice = picked.filter((q) => q.kind === "choice");
  const open = picked.filter((q) => q.kind === "open");
  if (opts.shuffleQuestions) {
    shuffle(choice, rand);
    shuffle(open, rand);
  }
  return [...choice, ...open].map((q) => {
    const o = q.options.map((_, i) => i);
    if (opts.shuffleOptions) shuffle(o, rand);
    return { q: q.id, o };
  });
}

export interface Scoring {
  /** Right choice answers. */
  autoScore: number;
  /** Auto part plus the teacher's marks for open answers. */
  score: number;
  total: number;
  /** An open answer still waits for the teacher. */
  pending: boolean;
  /** Marks, with blank open answers already set to 0 (there is nothing to read). */
  grades: Record<string, OpenGrade>;
}

export function scoreAttempt(
  questions: readonly TestQuestion[],
  attempt: { items: readonly AttemptItem[]; answers: Record<string, number>; texts: Record<string, string>; grades: Record<string, OpenGrade> },
): Scoring {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const grades = { ...attempt.grades };
  let autoScore = 0;
  let openPoints = 0;
  let pending = false;
  for (const { q: id } of attempt.items) {
    const q = byId.get(id);
    if (!q) continue;
    if (q.kind === "choice") {
      if (attempt.answers[id] === q.correct) autoScore++;
      continue;
    }
    if (!grades[id] && !(attempt.texts[id] ?? "").trim()) grades[id] = { points: 0 };
    if (grades[id]) openPoints += grades[id].points;
    else pending = true;
  }
  return { autoScore, score: autoScore + openPoints, total: attempt.items.length, pending, grades };
}

/** `percent` and `passed` are unknown while open answers wait for the teacher. */
export function outcome(a: { score: number; total: number; pending: boolean }, passingPercent?: number): { percent: number | null; passed: boolean | null } {
  if (a.pending) return { percent: null, passed: null };
  const percent = a.total > 0 ? Math.round((a.score / a.total) * 100) : 0;
  return { percent, passed: passingPercent ? percent >= passingPercent : null };
}

/** What the student got right on one topic. `correct` can end in .5: a half mark on an open answer. */
export interface TopicStat {
  topic: string;
  correct: number;
  total: number;
  percent: number;
}

const stat = (topic: string, correct: number, total: number): TopicStat => ({ topic, correct, total, percent: total > 0 ? Math.round((correct / total) * 100) : 0 });

/**
 * Right answers per topic, topics in the order they first appear in the test. Questions without a topic are left out,
 * and so is an open answer the teacher has not graded yet (it is counted once it has been).
 */
export function topicBreakdown(
  questions: readonly TestQuestion[],
  attempt: { items: readonly AttemptItem[]; answers: Record<string, number>; grades: Record<string, OpenGrade> },
): TopicStat[] {
  const asked = new Set(attempt.items.map((i) => i.q));
  const sums = new Map<string, { correct: number; total: number }>();
  for (const q of questions) {
    if (!q.topic || !asked.has(q.id)) continue;
    const points = q.kind === "choice" ? (attempt.answers[q.id] === q.correct ? 1 : 0) : attempt.grades[q.id]?.points;
    if (points === undefined) continue;
    const sum = sums.get(q.topic) ?? { correct: 0, total: 0 };
    sum.correct += points;
    sum.total += 1;
    sums.set(q.topic, sum);
  }
  return [...sums].map(([topic, { correct, total }]) => stat(topic, correct, total));
}

/** Several attempts' worth of the same topic added up (the group's picture), weakest first. */
export function mergeTopics(parts: ReadonlyArray<readonly TopicStat[]>): TopicStat[] {
  const sums = new Map<string, { correct: number; total: number }>();
  for (const part of parts)
    for (const t of part) {
      const sum = sums.get(t.topic) ?? { correct: 0, total: 0 };
      sum.correct += t.correct;
      sum.total += t.total;
      sums.set(t.topic, sum);
    }
  return [...sums].map(([topic, { correct, total }]) => stat(topic, correct, total)).sort((a, b) => a.percent - b.percent || a.topic.localeCompare(b.topic));
}

/**
 * Mastery: the best graded attempt reached the pass mark. A test without a pass mark has nothing to master.
 * Retakes exist for exactly this: a student keeps trying until the material is learned, not until the score is lucky.
 */
export function isMastered(bestPercent: number | null, passingPercent?: number): boolean {
  return !!passingPercent && bestPercent !== null && bestPercent >= passingPercent;
}

export interface RetakeRule {
  retakes?: boolean;
  passingPercent?: number;
  /** Attempts in all, the first one included; absent means no limit. */
  maxAttempts?: number;
}

export interface AttemptSummary {
  status: "in_progress" | "finished";
  /** Stopped because of violations. */
  flagged: boolean;
  /** An open answer still waits for the teacher. */
  pending: boolean;
  /** Null while it is not graded. */
  percent: number | null;
}

/**
 * May the student start another attempt? Only when the test allows retakes, the last attempt is over and graded, was
 * not stopped for violations (that is for the teacher to forgive), the pass mark is not reached yet and attempts are
 * left. `attempts` are the student's attempts at this test, oldest first.
 */
export function canRetake(rule: RetakeRule, attempts: readonly AttemptSummary[]): boolean {
  const last = attempts[attempts.length - 1];
  if (!rule.retakes || !rule.passingPercent || !last) return false;
  if (last.status !== "finished" || last.pending || last.flagged) return false;
  if (rule.maxAttempts && attempts.length >= rule.maxAttempts) return false;
  const best = attempts.reduce<number | null>((m, a) => (a.percent === null ? m : Math.max(m ?? 0, a.percent)), null);
  return !isMastered(best, rule.passingPercent);
}
