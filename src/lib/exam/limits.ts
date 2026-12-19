/** Longest texts and biggest counts accepted. The editor reports what is over; the server enforces it. */
export const LIMITS = {
  question: 3000,
  option: 1000,
  reference: 5000,
  /** The topic a question belongs to ("Endocrine system"). */
  topic: 80,
  /** Why the right answer is right: what the student reads once the answers are shown. */
  explanation: 1500,
  /** What a student may type for one open question. */
  answer: 4000,
  /** A teacher's comment on one answer. */
  comment: 1000,
  /** Options of one choice question. */
  options: 10,
  /** Questions in one test. */
  questions: 300,
  /** The whole text of a test, in characters. */
  source: 200_000,
} as const;
