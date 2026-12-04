import { z } from "zod";

// Messages are dictionary keys under `auth.errors` — the UI translates them.
const email = z.string().trim().min(1, "required").email("invalidEmail");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "required"),
});

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(2, "nameShort").max(60),
    lastName: z.string().trim().min(2, "nameShort").max(60),
    email,
    role: z.enum(["student", "teacher"]),
    password: z.string().min(8, "passwordShort").max(200),
    confirm: z.string().min(1, "required"),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "passwordMismatch" });

export const forgotSchema = z.object({ email });

export const newsletterSchema = z.object({ email });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
