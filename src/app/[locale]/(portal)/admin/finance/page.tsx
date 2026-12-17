import { Banknote, Landmark, Percent, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ActivityChart } from "@/features/analytics/ActivityChart";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { PayoutsPanel, TransactionsTable } from "@/features/finance/TransactionsTable";
import { currencyLabel, formatCurrency, formatKey } from "@/lib/date";
import { getDictionary, withLocale } from "@/lib/i18n";
import { getFinanceSummary, listPayouts, listTransactions } from "@/server/dal/finance.dal";
import { resolveLocale } from "@/server/locale";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { redirect } from "next/navigation";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.finance.title };
}

export default async function AdminFinancePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  if (!(await arePaymentsEnabled())) redirect(withLocale(locale, "/admin/settings")); // the switch lives there
  const f = getDictionary(locale).admin.finance;
  const [summary, transactions, payouts] = await Promise.all([getFinanceSummary(), listTransactions(30), listPayouts()]);

  return (
    <>
      <PageHeader title={f.title} subtitle={f.subtitle} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={f.kpi.gross} value={formatCurrency(summary.gross, locale)} icon={<Banknote />} />
        <KpiStatCard label={f.kpi.platform} value={formatCurrency(summary.platform, locale)} icon={<Percent />} hint={f.share} />
        <KpiStatCard label={f.kpi.refunds} value={formatCurrency(summary.refunds, locale)} icon={<Undo2 />} />
        <KpiStatCard label={f.kpi.payouts} value={formatCurrency(summary.pendingPayouts, locale)} icon={<Landmark />} />
      </div>

      <RimCard className="mt-6">
        <SectionTitle title={f.revenue.title} subtitle={f.revenue.subtitle} />
        <ActivityChart labels={summary.keys.map((k) => formatKey(k, locale, { day: "numeric", month: "short" }))} values={summary.series} ariaLabel={f.revenue.title} suffix={` ${currencyLabel(locale)}`} />
      </RimCard>

      <section className="mt-8">
        <SectionTitle title={f.payouts.title} subtitle={f.payouts.subtitle} />
        <PayoutsPanel rows={payouts} locale={locale} />
      </section>

      <section className="mt-8">
        <SectionTitle title={f.transactions.title} subtitle={f.transactions.subtitle} />
        <TransactionsTable rows={transactions} locale={locale} />
      </section>
    </>
  );
}
