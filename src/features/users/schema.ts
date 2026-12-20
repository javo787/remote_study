import { z } from "zod";
import { parseYouTubeId } from "@/lib/media";

// Messages are dictionary keys under `auth.errors`.
const optional = (max: number) => z.string().trim().max(max).optional();

export const profileSchema = z.object({
  firstName: z.string().trim().min(2, "nameShort").max(60),
  lastName: z.string().trim().min(2, "nameShort").max(60),
  email: z.string().trim().min(1, "required").email("invalidEmail"),
  phone: optional(40),
  country: optional(80),
  headline: optional(100),
  bio: optional(600),
  introVideo: optional(200).refine((v) => !v || !!parseYouTubeId(v), "invalidVideo"),
  languages: z.string().trim().max(20).optional(),
  experienceYears: z.string().trim().regex(/^\d{0,2}$/, "invalidYears").optional(),
});

export const passwordSchema = z
  .object({
    current: z.string().min(1, "required"),
    next: z.string().min(8, "passwordShort").max(200),
    confirm: z.string().min(1, "required"),
  })
  .refine((d) => d.next === d.confirm, { path: ["confirm"], message: "passwordMismatch" });

export const platformSettingsSchema = z.object({
  name: z.string().trim().min(2, "nameShort").max(60),
  supportEmail: z.string().trim().min(1, "required").email("invalidEmail"),
  commission: z.coerce.number({ message: "numberInvalid" }).min(0, "numberInvalid").max(100, "numberInvalid"),
  defaultLocale: z.enum(["en", "ru", "tg", "uz"]),
  // An unchecked checkbox is simply absent from the form.
  paymentsEnabled: z.preprocess((v) => v === "on", z.boolean()),
});
