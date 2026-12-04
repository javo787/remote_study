import type { ReactNode } from "react";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Admin area: every route below is admin-only (checked again inside the DAL on each query). */
export default async function AdminAreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["admin"], locale);
  return children;
}
