import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { RimCard } from "@/components/ui/RimCard";
import { MiniBars } from "@/features/analytics/MiniBars";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { Trend } from "@/lib/progress";
import { getMyCheckProgress } from "@/server/dal/checks.dal";
import type { Locale } from "@/types";

const TREND_ICON = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;
const TREND_COLOR: Record<Trend, string> = { up: "text-[var(--st-ok-fg)]", down: "text-[var(--st-bad-fg)]", flat: "text-muted" };

/** A student's own line: how their latest checks went and where it is heading. Stays away until there is a result. */
export async function MyChecks({ locale }: { locale: Locale }) {
  const m = getDictionary(locale).check.mine;
  const { items, average, trend } = await getMyCheckProgress();
  if (items.length === 0) return null;
  const Icon = trend ? TREND_ICON[trend] : null;
  return (
    <RimCard className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{m.title}</h2>
        <p className="flex items-center gap-3 text-sm text-ink-2">
          {average !== null && <span>{fmt(m.average, { n: average })}</span>}
          {Icon && trend && (
            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${TREND_COLOR[trend]}`}>
              <Icon className="size-4" aria-hidden="true" />
              {m.trend[trend]}
            </span>
          )}
        </p>
      </div>
      <MiniBars className="mt-3" values={items.map((i) => i.percent)} labels={items.map((i) => formatDate(i.at, locale, { month: "short", day: "numeric" }))} ariaLabel={m.title} />
    </RimCard>
  );
}
