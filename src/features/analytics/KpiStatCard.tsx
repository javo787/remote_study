import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { IconChip } from "@/components/ui/IconChip";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";

/** Headline number with an optional week-over-week delta. `deltaPct: null` means "no baseline" and renders nothing. */
export function KpiStatCard({
  label,
  value,
  icon,
  deltaPct,
  deltaLabel,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  deltaPct?: number | null;
  deltaLabel?: string;
  hint?: ReactNode;
  className?: string;
}) {
  const up = (deltaPct ?? 0) > 0;
  const flat = deltaPct === 0;
  const Arrow = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <RimCard className={cn("flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <p className="mt-2 line-clamp-2 text-[28px] font-bold leading-[1.1] tracking-tight text-ink tabular-nums">{value}</p>
        {deltaPct != null ? (
          <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold",
                flat ? "bg-[var(--st-neutral-bg)] text-[var(--st-neutral-fg)]" : up ? "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]" : "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]",
              )}
            >
              <Arrow className="size-3" aria-hidden="true" />
              {deltaPct > 0 ? "+" : ""}
              {deltaPct}%
            </span>
            {deltaLabel && <span className="text-muted">{deltaLabel}</span>}
          </p>
        ) : hint ? (
          <p className="mt-3 text-xs text-muted">{hint}</p>
        ) : null}
      </div>
      <IconChip size="lg" tone="accent">
        {icon}
      </IconChip>
    </RimCard>
  );
}
