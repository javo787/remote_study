import { z } from "zod";
import { MATERIAL_KINDS, MATERIAL_LIMITS } from "@/lib/library";

/** An empty optional field means "not set". */
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && !v.trim() ? undefined : v), z.string().trim().max(max, "textLong").optional());

export const idSchema = z.string().min(1).max(64);

// Messages are dictionary keys under `library.errors`.
export const materialSchema = z.object({
  courseIds: z.array(idSchema).min(1, "noCourse").max(MATERIAL_LIMITS.courses, "noCourse"),
  title: z.string().trim().min(2, "titleShort").max(MATERIAL_LIMITS.title, "textLong"),
  author: optionalText(MATERIAL_LIMITS.author),
  description: optionalText(MATERIAL_LIMITS.description),
  kind: z.enum(MATERIAL_KINDS),
  published: z.boolean(),
});

/** Size and type are judged by the data layer: it has the limits and answers with a reason. */
export const uploadSchema = materialSchema.extend({
  fileName: z.string().min(1).max(300),
  size: z.number().int().positive(),
});
