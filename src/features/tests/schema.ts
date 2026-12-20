import { z } from "zod";
import { LIMITS } from "@/lib/exam/limits";

/** An empty number field means "not set". */
const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(min).max(max).optional());

// Messages are dictionary keys under `auth.errors`.
export const testSchema = z.object({
  courseId: z.string().min(1, "required"),
  title: z.string().trim().min(3, "titleShort").max(120),
  timeLimitMin: z.coerce.number({ message: "numberInvalid" }).int("numberInvalid").min(1, "numberInvalid").max(600, "numberInvalid"),
  passingPercent: optionalInt(1, 100),
  retakes: z.boolean(),
  maxAttempts: optionalInt(2, 20),
  questionsPerAttempt: optionalInt(1, LIMITS.questions),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  showAnswers: z.enum(["never", "submit", "closed"]),
  proctored: z.boolean(),
  maxViolations: z.coerce.number({ message: "numberInvalid" }).int("numberInvalid").min(1, "numberInvalid").max(20, "numberInvalid"),
  source: z.string().max(LIMITS.source),
}).superRefine((v, ctx) => {
  // A retake is measured against the pass mark: without one there is nothing to reach.
  if (v.retakes && !v.passingPercent) ctx.addIssue({ code: "custom", path: ["passingPercent"], message: "required" });
});
