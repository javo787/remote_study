import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Locale } from "@/types";

export interface WeekDay {
  /** The study day, `YYYY-MM-DD`. */
  day: string;
  answers: number;
  kept: boolean;
}

const utcDay = (day: string) => new Date(`${day}T00:00:00Z`);

/** "Mon", "пн"... for a study day. Study days are UTC dates, so the name must not shift with the viewer's time zone. */
export const weekdayName = (day: string, locale: Locale) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(utcDay(day));

/** "18 Dec" for a study day. */
export const dayLabel = (day: string, locale: Locale) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(utcDay(day));

/**
 * The last seven study days, oldest first, each as counted for the streak, practised a little, or missed. The meaning is
 * also written out for screen readers, so it does not rest on colour alone.
 */
export function WeekStrip({ days, locale, labels, size = "sm" }: { days: readonly WeekDay[]; locale: Locale; labels: { counted: string; missed: string }; size?: "sm" | "lg" }) {
  const big = size === "lg";
  return (
    <ol className={cn("flex", big ? "gap-2 sm:gap-3" : "gap-1")}>
      {days.map((d, i) => {
        const name = weekdayName(d.day, locale);
        const today = i === days.length - 1;
        return (
          <li key={d.day} className="flex flex-col items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex items-center justify-center",
                big ? "size-10 rounded-xl sm:size-11" : "size-4 rounded",
                d.kept ? "bg-[var(--ok)] text-white" : d.answers > 0 ? "bg-brand-dim ring-1 ring-inset ring-brand/40" : "bg-raised ring-1 ring-inset ring-line",
                big && today && "outline outline-2 outline-offset-2 outline-brand/60",
              )}
            >
              {big && d.kept && <Check className="size-5" strokeWidth={3} />}
            </span>
            {big && (
              <span aria-hidden="true" className={cn("text-[11px] font-medium", today ? "text-ink" : "text-muted")}>
                {name}
              </span>
            )}
            <span className="sr-only">
              {name}: {d.kept ? labels.counted : labels.missed}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
