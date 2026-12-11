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

export function toQuestions(parsed: ImportResult): TestQuestion[] {
  return parsed.questions.map((q, i) =>
    q.kind === "open"
      ? { id: `q${i + 1}`, kind: "open", text: q.text, options: [], correct: -1, ...(q.reference ? { reference: q.reference } : {}) }
      : { id: `q${i + 1}`, kind: "choice", text: q.text, options: q.options, correct: q.correctOption },
  );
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
