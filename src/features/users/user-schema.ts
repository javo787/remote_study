import { z } from "zod";
import { ROLES } from "@/lib/rbac";

export const roleChangeSchema = z.object({
  userId: z.string().min(1, "required"),
  role: z.enum(ROLES, { message: "required" }),
});

export const statusChangeSchema = z.object({
  userId: z.string().min(1, "required"),
  status: z.enum(["active", "suspended"], { message: "required" }),
});
