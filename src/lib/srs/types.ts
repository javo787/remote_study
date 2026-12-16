/**
 * Vocabulary shared by the server and the browser. Nothing in here imports ts-fsrs: the browser never schedules a card,
 * it only shows what the server decided (see scheduler.ts, which is used on the server alone).
 */

/** The four buttons of Anki: 1 Again, 2 Hard, 3 Good, 4 Easy. The numbers are ts-fsrs' own. */
export type Rating = 1 | 2 | 3 | 4;
export const RATINGS = [1, 2, 3, 4] as const satisfies readonly Rating[];
export const isRating = (value: unknown): value is Rating => value === 1 || value === 2 || value === 3 || value === 4;

/** ts-fsrs' `State` by number. A card a student has never answered has no record at all, so `new` is only ever a starting point. */
export const STATE = { new: 0, learning: 1, review: 2, relearning: 3 } as const;
export type StateCode = (typeof STATE)[keyof typeof STATE];

/** Everything FSRS remembers about one card of one student. Dates are ISO strings, like everywhere else in the store. */
export interface CardMemory {
  state: StateCode;
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  /** Index of the (re)learning step the card is on. */
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview?: string;
}

export type AnswerMode = "flip" | "type";

export const SRS = {
  /** A card on a learning step that falls due within this long may be shown now (Anki's "learn ahead"). */
  learnAheadMs: 20 * 60_000,
  /**
   * The study day changes at 05:00 in the app time zone, which is midnight UTC in Tajikistan and Uzbekistan: the same
   * moment ts-fsrs counts its days from. Studying at 02:00 still belongs to yesterday.
   */
  rolloverHour: 5,
  /** An answer faster than this was not read. Shown to the teacher, never used to refuse an answer. */
  rushedMs: 1500,
  /** One card adds at most this much to a student's study time (somebody left the tab open). */
  maxCardMs: 60_000,
  /** Cards sent to the browser in one go. */
  batch: 20,
  /** A day keeps the streak alive when this many cards were answered, or when the whole queue was cleared. */
  streakMinAnswers: 10,
  /** A card is "mastered" once it will not come back for this many days (Anki calls it mature). */
  masteredDays: 21,
  /** The longest the scheduler will wait before showing a card again. */
  maxIntervalDays: 180,
  /** How long the raw answer log is kept. */
  logKeepDays: 120,
  /** How long the per-day totals are kept. */
  dayKeepDays: 420,
} as const;

/** Longest texts and biggest counts accepted. The editor reports what is over; the server enforces it. */
export const DECK_LIMITS = {
  title: 80,
  description: 300,
  front: 400,
  back: 600,
  extra: 600,
  /** What a student may type for one card. */
  typed: 400,
  cardsPerDeck: 1000,
  /** The whole text of one import, in characters. */
  source: 200_000,
  newPerDay: { min: 1, max: 50, default: 10 },
  reviewsPerDay: { min: 10, max: 300, default: 100 },
} as const;

/* -------------------------------------------------------------------------- */
/* What the study screen and the server say to each other                      */
/* -------------------------------------------------------------------------- */

export type QueueKind = "new" | "learning" | "review";

/** Seconds until the card is due again after each rating: Again, Hard, Good, Easy. */
export type Intervals = readonly [number, number, number, number];

export interface QueueCard {
  cardId: string;
  deckId: string;
  deckTitle: string;
  mode: AnswerMode;
  kind: QueueKind;
  front: string;
  /** Only in "flip" decks. In "type" decks the answer stays on the server until the student has typed theirs. */
  back?: string;
  extra?: string;
  /** Seconds until a learning card's next step is due; 0 for a card that may be shown right now. */
  dueIn: number;
  intervals: Intervals;
}

export interface Counts {
  new: number;
  learning: number;
  review: number;
}

export interface QueueResponse {
  cards: QueueCard[];
  /** Everything left for today, including the cards in `cards`. */
  remaining: Counts;
  /** Cards answered today before this call, not counting answers too quick to have read the card. */
  answeredToday: number;
}

export interface NextState {
  /** Seconds until the card is due again; what the student's rating led to. */
  dueIn: number;
  /** The buttons' labels for the next time the card is shown. */
  intervals: Intervals;
}

export interface ReviewResponse {
  /** false: this answer had already been recorded (a retry), nothing changed. */
  applied: boolean;
  next: NextState;
  /**
   * Where the student's queue stands. Only sent when the request said `last` (the browser thinks the queue is empty);
   * if it is not, the browser asks for more cards instead of showing the finish screen.
   */
  remaining?: Counts;
}

export interface TypedResponse extends ReviewResponse {
  correct: boolean;
  /** The card's answer, now that the student has given theirs. */
  expected: string;
  extra?: string;
}
