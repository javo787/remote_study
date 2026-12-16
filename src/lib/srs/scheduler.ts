import { createEmptyCard, fsrs, generatorParameters, State, type Card, type Grade } from "ts-fsrs";
import { nextStudyDayStart } from "./day";
import { SRS, STATE, type CardMemory, type Intervals, type Rating, type StateCode } from "./types";

/**
 * The scheduling itself is FSRS, the algorithm Anki uses today, through `ts-fsrs` (MIT).
 * Used on the server only; the browser gets finished numbers (see types.ts).
 *
 * - 90 % retention: a card comes back when the student is about 90 % likely to still know it.
 * - Fuzz is off so the interval a button promises is exactly the interval it gives.
 * - Steps 1 min → 10 min for a new card and 10 min for a forgotten one, the same as Anki's defaults.
 */
const engine = fsrs(
  generatorParameters({
    request_retention: 0.9,
    maximum_interval: SRS.maxIntervalDays,
    enable_fuzz: false,
    enable_short_term: true,
    learning_steps: ["1m", "10m"],
    relearning_steps: ["10m"],
  }),
);

export const emptyMemory = (now: Date): CardMemory => {
  const card = createEmptyCard(now);
  return fromCard(card);
};

function toCard(m: CardMemory): Card {
  return {
    due: new Date(m.due),
    stability: m.stability,
    difficulty: m.difficulty,
    // Deprecated in ts-fsrs 5 and recomputed from `last_review` on every review, so it is not stored.
    elapsed_days: 0,
    scheduled_days: m.scheduledDays,
    learning_steps: m.learningSteps,
    reps: m.reps,
    lapses: m.lapses,
    state: m.state as State,
    last_review: m.lastReview ? new Date(m.lastReview) : undefined,
  };
}

function fromCard(c: Card): CardMemory {
  return {
    state: c.state as StateCode,
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    ...(c.last_review ? { lastReview: c.last_review.toISOString() } : {}),
  };
}

const secondsUntil = (due: Date, now: Date) => Math.max(0, Math.round((due.getTime() - now.getTime()) / 1000));

/** What each button would do: seconds until the card is due again after Again, Hard, Good and Easy. */
export function previewIntervals(m: CardMemory, now: Date): Intervals {
  const outcome = engine.repeat(toCard(m), now);
  return [outcome[1].card.due, outcome[2].card.due, outcome[3].card.due, outcome[4].card.due].map((d) => secondsUntil(d, now)) as unknown as Intervals;
}

/** The card after the student answered it. */
export function review(m: CardMemory, rating: Rating, now: Date): CardMemory {
  return fromCard(engine.next(toCard(m), now, rating as Grade).card);
}

/**
 * Is the card part of today's work? Learning steps are minutes, so they are compared with the clock (plus the
 * learn-ahead window); a review card is due on a day, so it counts from the start of that study day.
 */
export function isDue(m: Pick<CardMemory, "state" | "due">, now: Date): boolean {
  const due = Date.parse(m.due);
  if (m.state === STATE.review) return due < nextStudyDayStart(now).getTime();
  return due <= now.getTime() + SRS.learnAheadMs;
}

/** Will not come back for weeks: the student knows it. */
export const isMastered = (m: Pick<CardMemory, "state" | "scheduledDays">): boolean => m.state === STATE.review && m.scheduledDays >= SRS.masteredDays;
