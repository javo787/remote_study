/**
 * Vocabulary shared by the server and the browser. Nothing in here imports ts-fsrs. The server decides how every card is
 * scheduled; a browser that is working without a connection runs the same scheduler (scheduler.ts) on the same memory,
 * and the server replays its answers when they arrive (see study.dal.ts, `syncAnswers`).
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
  /** The most a browser may ask for at once to keep a whole day's work on the device. */
  prefetch: 300,
  /** Answers the browser sends to the server in one sync request. */
  syncBatch: 50,
  /** The most answers the server accepts in one sync request. */
  syncMax: 100,
  /** How far back an answer given without a connection may be dated (a longer gap is dated this far back). */
  maxOfflineDays: 7,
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
  /**
   * What the student's memory of the card is (flip decks, and not for a card they have never answered). It lets the
   * browser schedule the card by itself when there is no connection.
   */
  memory?: CardMemory;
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
  /** Whose cards these are: a device may hold the work of several students, and answers go back to their owner. */
  uid: string;
  /** The server's clock (ms since epoch) when the queue was cut; the browser measures its own clock against it. */
  serverNow: number;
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

/** One answer given on the student's own device, possibly without a connection. */
export interface OfflineAnswer {
  /** Made once per answer; an answer that is sent again (a lost reply) is recognised by it. */
  key: string;
  cardId: string;
  rating: Rating;
  durationMs: number;
  /** When it was given: ms since epoch on the server's clock, as the browser estimated it. */
  at: number;
  /** This answer emptied the browser's queue. The server checks, and may mark the day as cleared. */
  last?: boolean;
}

/**
 * What became of an answer. `applied` is counted; `duplicate` had been counted before; the rest were refused for good:
 * `stale` (the card has moved on, e.g. it was answered on another device later), `notDue` and `limit` (the daily rules)
 * and `gone` (the card or deck is no longer there for this student, or is typed, which only works online).
 */
export type SyncStatus = "applied" | "duplicate" | "stale" | "notDue" | "limit" | "gone";

export interface SyncResult {
  key: string;
  status: SyncStatus;
}

export interface SyncResponse {
  /** One per answer sent, in the same order; every one of them is final and may leave the outbox. */
  results: SyncResult[];
  serverNow: number;
  /** Only when an answer said `last`: where the queue stands now, and how many answers count today. */
  remaining?: Counts;
  answeredToday?: number;
}
