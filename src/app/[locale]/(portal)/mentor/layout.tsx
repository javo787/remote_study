import type { ReactNode } from "react";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Mentor area: the person in the room with the students. Admins may look in too. */
export default async function MentorAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["mentor", "admin"], locale);
  return children;
}
