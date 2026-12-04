import { redirect } from "next/navigation";
import { withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export default async function CoursesIndex({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  redirect(withLocale(locale, "/dashboard/courses/live"));
}
