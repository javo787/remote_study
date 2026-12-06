import type { Metadata } from "next";
import { UsageOverviewView } from "@/features/usage/UsageOverviewView";
import { getDictionary } from "@/lib/i18n";
import { parseRange } from "@/lib/usage";
import { getUsageOverview } from "@/server/dal/usage.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.analytics.title };
}

export default async function AdminAnalyticsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ range?: string }> }) {
  const locale = await resolveLocale(params);
  const range = parseRange((await searchParams).range);
  const data = await getUsageOverview(range);
  return <UsageOverviewView data={data} locale={locale} range={range} />;
}
