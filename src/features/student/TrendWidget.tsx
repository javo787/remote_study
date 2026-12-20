import { LearningTrendWidget } from "@/components/layout/LearningTrendWidget";
import { Skeleton } from "@/components/ui/Skeleton";
import { fmt, getDictionary } from "@/lib/i18n";
import { getLearningTrend } from "@/server/dal/analytics.dal";
import type { Locale } from "@/types";

/** The sidebar's seven-day chart, streamed in behind the page instead of holding the whole page back. */
export async function TrendWidget({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const values = await getLearningTrend();
  return <LearningTrendWidget title={t.topbar.learningTrend} values={values} caption={fmt(t.student.overview.activity.lessons, { n: values.reduce((a, b) => a + b, 0) })} />;
}

export const TrendWidgetFallback = () => <Skeleton className="h-24 w-full rounded-2xl" />;
