import type { ReactNode } from "react";
import { AREA_ROLES } from "@/lib/rbac";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Team area: for the senior teacher the admin appointed, nobody else (an admin has no team to look at). */
export default async function SeniorAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(AREA_ROLES.senior!, locale);
  return children;
}
