import { getStudentToday } from "@/server/dal/today.dal";
import type { Locale } from "@/types";
import { TodayPanel } from "./TodayPanel";

/** "Today" as its own streamed block, so it appears as soon as its few queries are done. */
export async function TodaySection({ locale }: { locale: Locale }) {
  return <TodayPanel today={await getStudentToday()} locale={locale} />;
}
