import { z } from "zod";
import { DECK_LIMITS } from "@/lib/srs/types";

/** Which pair of pages a teacher or a mentor is working in; the decks are the same, the address differs. */
export type Area = "teacher" | "mentor";

const whole = (min: number, max: number) =>
  z.coerce.number({ message: "numberInvalid" }).int("numberInvalid").min(min, "numberInvalid").max(max, "numberInvalid");

/** Messages are dictionary keys under `auth.errors`. */
export const deckSchema = z.object({
  courseId: z.string().min(1, "required"),
  title: z.string().trim().min(1, "required").max(DECK_LIMITS.title),
  description: z.string().trim().max(DECK_LIMITS.description).optional(),
  answerMode: z.enum(["flip", "type"]),
  newPerDay: whole(DECK_LIMITS.newPerDay.min, DECK_LIMITS.newPerDay.max),
  reviewsPerDay: whole(DECK_LIMITS.reviewsPerDay.min, DECK_LIMITS.reviewsPerDay.max),
});

export const cardSchema = z.object({
  front: z.string().trim().min(1, "required").max(DECK_LIMITS.front),
  back: z.string().trim().min(1, "required").max(DECK_LIMITS.back),
  extra: z.string().trim().max(DECK_LIMITS.extra).optional(),
});
