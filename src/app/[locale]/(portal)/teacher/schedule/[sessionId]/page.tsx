import type { Metadata } from "next";
import { AttendanceScreen } from "@/features/attendance/AttendanceScreen";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).mentor.attendance.title };
}

export default async function AttendancePage({ params }: { params: Promise<{ locale: string; sessionId: string }> }) {
  const { sessionId } = await params;
  const locale = await resolveLocale(params);
  return <AttendanceScreen sessionId={sessionId.slice(0, 64)} locale={locale} backHref={withLocale(locale, "/teacher/schedule")} />;
}
