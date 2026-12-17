import { z } from "zod";
import { isUploadedVideo, parseYouTubeId } from "@/lib/media";

// Messages are dictionary keys under `auth.errors` — the UI translates them.
export const LESSON_KINDS = ["video", "reading", "quiz", "live"] as const;
export const COURSE_FORMATS = ["live", "recorded"] as const;
export const COURSE_LEVELS = ["beginner", "intermediate", "advanced"] as const;

const optionalNumber = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number("numberInvalid").min(0, "numberInvalid").max(max, "numberInvalid").optional(),
  );

const lessonSchema = z.object({
  title: z.string().trim().min(2, "nameShort").max(120, "nameShort"),
  durationMin: z.number("numberInvalid").int("numberInvalid").min(1, "numberInvalid").max(600, "numberInvalid"),
  kind: z.enum(LESSON_KINDS, "invalid"),
  /** Optional YouTube link or id; stored as the bare id. */
  video: z
    .string()
    .trim()
    .max(300, "invalid")
    .optional()
    .refine((v) => !v || !!parseYouTubeId(v) || isUploadedVideo(v), "invalid")
    .transform((v) => (v && isUploadedVideo(v) ? v : parseYouTubeId(v))),
});

const moduleSchema = z.object({
  title: z.string().trim().min(2, "nameShort").max(120, "nameShort"),
  lessons: z.array(lessonSchema).min(1, "needModule"),
});

const basics = {
  title: z.string().trim().min(4, "titleShort").max(120, "titleShort"),
  categoryId: z.string().min(1, "required"),
  format: z.enum(COURSE_FORMATS, "invalid"),
  level: z.enum(COURSE_LEVELS, "invalid"),
  price: optionalNumber(10_000).transform((v) => v ?? 0),
  compareAtPrice: optionalNumber(10_000),
};

/** A draft only needs the basics; anything half-written in the curriculum is kept as typed. */
export const draftCourseSchema = z.object({
  ...basics,
  summary: z.string().trim().max(600, "invalid"),
  curriculum: z.array(z.unknown()).default([]),
});

/** Submitting for review needs a summary and a complete curriculum. */
export const submitCourseSchema = z.object({
  ...basics,
  summary: z.string().trim().min(1, "required").max(600, "invalid"),
  curriculum: z.array(moduleSchema).min(1, "needModule"),
});

export type SubmitCourseInput = z.infer<typeof submitCourseSchema>;
