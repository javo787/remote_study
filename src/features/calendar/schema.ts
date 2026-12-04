import { z } from "zod";
import { isValidKey } from "@/lib/date";

// Messages are dictionary keys under `auth.errors`.
const dateKey = z.string().refine(isValidKey, "required");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "required");

export const sessionSchema = z.object({
  courseId: z.string().min(1, "required"),
  title: z.string().trim().min(3, "titleShort").max(120),
  date: dateKey,
  time,
  durationMin: z.coerce.number({ message: "numberInvalid" }).int("numberInvalid").min(15, "numberInvalid").max(480, "numberInvalid"),
});

export const assignmentSchema = z.object({
  courseId: z.string().min(1, "required"),
  title: z.string().trim().min(3, "titleShort").max(120),
  date: dateKey,
  maxScore: z.coerce.number({ message: "numberInvalid" }).int("numberInvalid").min(1, "numberInvalid").max(1000, "numberInvalid"),
});
