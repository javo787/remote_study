import type { ReactNode } from "react";
import { AREA_ROLES } from "@/lib/rbac";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Instructor area: teachers, senior teachers (who also see their team's courses) and admins (who reuse these pages for any course). */
export default async function TeacherAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(AREA_ROLES.teacher!, locale);
  return children;
}
