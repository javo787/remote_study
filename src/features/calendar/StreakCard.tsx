import { Flame } from "lucide-react";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { addDays, formatKey, todayKey } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { Locale } from "@/types";

export function StreakCard({ days, last7, locale }: { days: number; last7: boolean[]; locale: Locale }) {
  const t = getDictionary(locale);
  const today = todayKey();
  return (
    <RimCard>
      <div className="flex items-center gap-3">
        <span className={cn("inline-flex size-12 items-center justify-center rounded-full", days > 0 ? "bg-brand-dim text-brand" : "bg-raised text-muted")}>
          <Flame className="size-6" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">{t.calendar.streak.title}</p>
          <p className="text-xs text-muted">{days > 0 ? fmt(t.calendar.streak.days, { n: days }) : t.calendar.streak.none}</p>
        </div>
      </div>
      <ol className="mt-5 flex justify-between" aria-label={t.calendar.streak.title}>
        {last7.map((on, i) => {
          const key = addDays(today, i - 6);
          return (
            <li key={key} className="flex flex-col items-center gap-1.5">
              <span
                className={cn("inline-flex size-8 items-center justify-center rounded-full text-[11px] font-bold", on ? "bg-brand text-[var(--on-primary)]" : "bg-raised text-muted ring-1 ring-line")}
              >
                {on ? "✓" : ""}
                <span className="sr-only">{on ? t.calendar.lessonDone : ""}</span>
              </span>
              <span className="text-[10px] uppercase text-muted">{formatKey(key, locale, { weekday: "narrow" })}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-muted">{t.calendar.streak.note}</p>
    </RimCard>
  );
}
