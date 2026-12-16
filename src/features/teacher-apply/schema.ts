import { z } from "zod";

// Messages are dictionary keys under `auth.errors`.
export const applySchema = z.object({
  about: z.string().trim().min(30, "aboutShort").max(1500, "aboutLong"),
  contact: z.string().trim().min(5, "contactShort").max(120),
});

export const decisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(500).optional(),
});
