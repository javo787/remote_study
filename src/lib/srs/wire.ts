import { z } from "zod";
import { DECK_LIMITS, SRS } from "./types";

/** What a browser may ask of `/api/cards`. Checked on the server; the browser only builds these. */

const id = z.string().min(1).max(80);
const rating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
/** Nobody studies one card for an hour: anything longer is a mistake, not an answer. */
const millis = z.number().min(0).max(3_600_000);

export const offlineAnswerSchema = z.object({
  key: id,
  cardId: id,
  rating,
  durationMs: millis,
  at: z.number().min(0),
  last: z.boolean().optional(),
});

export const cardsRequest = z.discriminatedUnion("op", [
  // The cards to study: a few at a time, or a whole day's work for a device to keep.
  z.object({
    op: z.literal("queue"),
    deckId: id.optional(),
    exclude: z.array(id).max(SRS.prefetch * 2).optional(),
    limit: z.number().int().min(1).max(SRS.prefetch).optional(),
  }),
  // A typed answer, which only the server can judge.
  z.object({
    op: z.literal("typed"),
    cardId: id,
    text: z.string().max(DECK_LIMITS.typed * 4),
    durationMs: millis,
    key: id,
    last: z.boolean().optional(),
    deckId: id.optional(),
  }),
  // Answers the device kept (see study.dal.ts, `syncAnswers`).
  z.object({
    op: z.literal("sync"),
    uid: id,
    answers: z.array(offlineAnswerSchema).max(SRS.syncMax),
  }),
]);

export type CardsRequest = z.infer<typeof cardsRequest>;
