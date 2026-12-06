import type { ReactNode } from "react";
import { ProgressBar } from "@/components/ui/Progress";

/** Rows of "label … value" with a bar scaled to the largest row. Used for every breakdown on the usage pages. */
export function ShareList({ rows, empty }: { rows: Array<{ key: string; label: ReactNode; value: ReactNode; hint?: ReactNode; weight: number }>; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.weight));
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-ink">{r.label}</span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-2">{r.value}</span>
          </div>
          <ProgressBar value={(r.weight / max) * 100} label={typeof r.label === "string" ? r.label : undefined} />
          {r.hint && <p className="mt-1 text-xs text-muted">{r.hint}</p>}
        </li>
      ))}
    </ul>
  );
}
