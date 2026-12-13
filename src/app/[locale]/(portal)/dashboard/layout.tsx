import type { ReactNode } from "react";
import { AREA_ROLES } from "@/lib/rbac";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Learner area. Mentors have their own screen and are sent there. */
export default async function DashboardAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(AREA_ROLES.dashboard!, locale);
  return children;
}
