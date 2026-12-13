import { z } from "zod";

export const roleChangeSchema = z.object({
  userId: z.string().min(1, "required"),
  role: z.enum(["student", "teacher", "mentor", "admin"], { message: "required" }),
});

export const statusChangeSchema = z.object({
  userId: z.string().min(1, "required"),
  status: z.enum(["active", "suspended"], { message: "required" }),
});
