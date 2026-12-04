import { cn } from "@/lib/cn";

/** Tiny bar chart (CSS only). Values are scaled to the tallest bar; today (last) bar is highlighted. */
export function MiniBars({
  values,
  labels,
  ariaLabel,
  className,
  highlightLast = true,
}: {
  values: number[];
  labels?: string[];
  ariaLabel: string;
  className?: string;
  highlightLast?: boolean;
}) {
  const max = Math.max(1, ...values);
  return (
    <div role="img" aria-label={ariaLabel} className={cn("flex h-24 items-end gap-1.5", className)}>
      {values.map((v, i) => {
        const last = highlightLast && i === values.length - 1;
        return (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={labels ? `${labels[i]}: ${v}` : String(v)}>
            <div
              className={cn("w-full rounded-t-md transition-[height] duration-500", last ? "bg-brand" : "bg-brand/35")}
              style={{ height: `${Math.max(v === 0 ? 4 : 10, (v / max) * 100)}%` }}
            />
            {labels && <span className="text-[10px] leading-none text-muted">{labels[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}
