import type { ReactNode } from "react";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Instructor area: teachers and admins only (admins reuse these pages for any course). */
export default async function TeacherAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["teacher", "admin"], locale);
  return children;
}
