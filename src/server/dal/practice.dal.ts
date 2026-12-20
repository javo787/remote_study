import "server-only";
import { PRACTICE, PRACTICE_SCHEMA, acceptPicked, parsePractice, practiceBrief, practiceSystem, type PracticeQuestion, type PracticeSample } from "@/lib/exam/practice";
import { askGemini } from "@/server/ai";
import { getStore } from "@/server/db";
import type { AttemptRecord } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { ExamError, ownTest, saveTest } from "./tests.dal";

/**
 * Practice for a weak topic. The model drafts, the teacher decides: a draft is shown to the teacher only, becomes a
 * test only when the teacher picks questions, and that test starts as a draft that no student can see until the
 * teacher opens it. The answers of students never leave the server: the model gets the course name, the topic and
 * questions that are already in the course, nothing about any person.
 */

/** A teacher may ask this many times an hour, and all teachers together this many a day (the key has a free tier to protect). */
const PER_TEACHER = { limit: 8, windowSec: 3600 };
const PER_DAY = { limit: 400, windowSec: 86_400 };
/** Below this share of the group right, a question is shown to the model as one the group struggles with. */
const MISSED_BELOW = 0.6;

async function ownTopic(testId: string, topic: string) {
  const own = await ownTest(testId);
  // The topic must be one of this test's own: nothing else of the caller's text goes into a prompt.
  if (typeof topic !== "string" || !own.test.questions.some((q) => q.topic === topic)) throw new NotFoundError();
  return own;
}

/** Each student's first finished attempt: what they knew before any retake. */
async function firstAttempts(testId: string): Promise<AttemptRecord[]> {
  const { attempts } = await getStore();
  const done = (await attempts.find({ testId, status: "finished" })).sort((a, b) => (a.finishedAt ?? "").localeCompare(b.finishedAt ?? ""));
  const first = new Map<string, AttemptRecord>();
  for (const a of done) if (!first.has(a.studentId)) first.set(a.studentId, a);
  return [...first.values()];
}

/** Up to five new questions on one topic of a test, for the teacher to read. Nothing is saved. */
export async function suggestPracticeQuestions(testId: string, topic: string): Promise<PracticeQuestion[]> {
  const { user, test, course } = await ownTopic(testId, topic);
  if (!(await rateLimit(`practice:${user.id}`, PER_TEACHER.limit, PER_TEACHER.windowSec)).ok) throw new ExamError("rateLimited");
  if (!(await rateLimit("practice:all", PER_DAY.limit, PER_DAY.windowSec)).ok) throw new ExamError("aiUnavailable");

  const { tests } = await getStore();
  const first = await firstAttempts(testId);
  const rate = (id: string, correct: number): number | null => {
    const asked = first.filter((a) => a.items.some((i) => i.q === id));
    return asked.length ? asked.filter((a) => a.answers[id] === correct).length / asked.length : null;
  };

  const samples: Array<PracticeSample & { rate: number | null }> = test.questions
    .filter((q) => q.topic === topic)
    .map((q) => {
      const r = q.kind === "choice" ? rate(q.id, q.correct) : null;
      return { text: q.text, ...(q.kind === "choice" ? { right: q.options[q.correct] } : {}), missed: r !== null && r < MISSED_BELOW, rate: r };
    })
    .sort((a, b) => (a.rate ?? 2) - (b.rate ?? 2)); // the ones the group got wrong first: they are what the new questions are about

  // Questions the course already has on this topic (this test and its sisters, practice tests of earlier rounds included).
  const sisters = await tests.find({ courseId: test.courseId });
  const existing = [...new Set(sisters.flatMap((t) => t.questions.filter((q) => q.topic === topic || t.id === test.id).map((q) => q.text)))];

  const raw = await askGemini(practiceSystem(PRACTICE.count), practiceBrief({ course: course.title, topic, samples }), { json: PRACTICE_SCHEMA, temperature: 0.7, timeoutMs: 40_000 });
  if (!raw) throw new ExamError("aiUnavailable");
  const drafts = parsePractice(raw, existing);
  if (drafts.length < PRACTICE.min) throw new ExamError("aiBad");
  return drafts;
}

/**
 * The questions the teacher picked become a new test in the same course, still a draft (nobody sees it, nobody is
 * notified until the teacher opens it). It goes through `saveTest` like any test the teacher types: same importer, same
 * limits. Students may retake it until they reach the pass mark, and they see the explanations right after they submit:
 * that is the point of it.
 */
export async function createPracticeTest(testId: string, topic: string, title: string, picked: unknown): Promise<string> {
  const { test } = await ownTopic(testId, topic);
  const { source, questions } = acceptPicked(topic, picked);
  if (!questions.length) throw new ExamError("noQuestions");
  return saveTest(null, {
    courseId: test.courseId,
    title: title.trim().slice(0, 120),
    timeLimitMin: Math.max(5, questions.length * 2),
    passingPercent: PRACTICE.passMark,
    retakes: true,
    shuffleQuestions: true,
    shuffleOptions: true,
    showAnswers: "submit",
    proctored: false,
    maxViolations: 3,
    source,
  });
}
