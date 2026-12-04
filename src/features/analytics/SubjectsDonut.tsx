import { cn } from "@/lib/cn";

const PALETTE = ["#ff8a00", "#3b82f6", "#10b981", "#8b5cf6", "#ec4899", "#06b6d4", "#94a3b8"];

/** Donut with a legend that always carries label + number, so colour is never the only signal. */
export function SubjectsDonut({
  slices,
  centerValue,
  centerLabel,
  ariaLabel,
  className,
}: {
  slices: Array<{ label: string; value: number }>;
  centerValue?: string | number;
  centerLabel?: string;
  ariaLabel: string;
  className?: string;
}) {
  const shown = slices.length > 6 ? [...slices.slice(0, 6), { label: "…", value: slices.slice(6).reduce((n, s) => n + s.value, 0) }] : slices;
  const total = shown.reduce((n, s) => n + s.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className={cn("flex flex-col items-center gap-5 sm:flex-row", className)}>
      <div className="relative size-40 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={ariaLabel}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--chart-grid)" strokeWidth="14" />
          {total > 0 &&
            shown.map((s, i) => {
              const len = (s.value / total) * c;
              const el = (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={PALETTE[i % PALETTE.length]}
                  strokeWidth="14"
                  strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-ink tabular-nums">{centerValue ?? total}</span>
          {centerLabel && <span className="text-[11px] text-muted">{centerLabel}</span>}
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {shown.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2.5 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-ink-2">{s.label}</span>
            <span className="font-semibold text-ink tabular-nums">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
