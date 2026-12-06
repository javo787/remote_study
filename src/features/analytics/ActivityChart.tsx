"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Area/line chart in plain SVG. The plot is stretched with preserveAspectRatio="none" and
 * non-scaling strokes; axis labels are HTML so text never distorts. Hover/touch shows a tooltip.
 */
export function ActivityChart({
  labels,
  values,
  ariaLabel,
  prefix = "",
  suffix = "",
  height = 220,
  className,
}: {
  labels: string[];
  values: number[];
  ariaLabel: string;
  prefix?: string;
  suffix?: string;
  height?: number;
  className?: string;
}) {
  const gradient = useId();
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const n = values.length;
  const rawMax = Math.max(1, ...values);
  const step = niceStep(rawMax / 4);
  const max = Math.ceil(rawMax / step) * step;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);

  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 100;
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(v)}`).join(" ");
  const area = n > 1 ? `${line} L100,100 L0,100 Z` : "";

  function onMove(clientX: number) {
    const el = box.current;
    if (!el || n === 0) return;
    const r = el.getBoundingClientRect();
    // In RTL the plot is mirrored with CSS, so measure from the physical left edge consistently.
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    setActive(Math.round(ratio * (n - 1)));
  }

  const labelEvery = Math.max(1, Math.ceil(n / 8)); // at most ~8 labels so a 30- or 90-day axis stays readable
  const fmt = (v: number) => `${prefix}${Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1)}${suffix}`;

  return (
    <div className={cn("w-full", className)}>
      <div className="flex gap-3" style={{ height }}>
        <div className="relative w-9 shrink-0 text-end text-[11px] text-muted tabular-nums" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute end-0 -translate-y-1/2" style={{ top: `${y(t)}%` }}>
              {t >= 1000 ? `${t / 1000}k` : t}
            </span>
          ))}
        </div>
        <div
          ref={box}
          dir="ltr"
          className="relative min-w-0 flex-1 touch-pan-y"
          onPointerMove={(e) => onMove(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onPointerDown={(e) => onMove(e.clientX)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" role="img" aria-label={ariaLabel}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <line key={t} x1="0" x2="100" y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray={t === 0 ? undefined : "3 4"} />
            ))}
            {area && <path d={area} fill={`url(#${gradient})`} />}
            <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>

          {active !== null && (
            <>
              <span className="pointer-events-none absolute inset-y-0 w-px bg-brand/40" style={{ left: `${x(active)}%` }} />
              <span
                className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand ring-4 ring-brand/25"
                style={{ left: `${x(active)}%`, top: `${y(values[active] ?? 0)}%` }}
              />
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-[#0e1633] px-2.5 py-1.5 text-xs text-white shadow-soft"
                style={{ left: `${Math.min(88, Math.max(12, x(active)))}%`, top: `calc(${y(values[active] ?? 0)}% - 12px)` }}
              >
                <span className="block text-[10px] uppercase tracking-wide text-white/60">{labels[active]}</span>
                <span className="font-semibold tabular-nums">{fmt(values[active] ?? 0)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-2 flex gap-3" aria-hidden="true">
        <span className="w-9 shrink-0" />
        <div dir="ltr" className="relative h-4 min-w-0 flex-1 text-[11px] text-muted">
          {labels.map((l, i) =>
            i % labelEvery === 0 ? (
              <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(i)}%` }}>
                {l}
              </span>
            ) : null,
          )}
        </div>
      </div>

      <ul className="sr-only">
        {labels.map((l, i) => (
          <li key={i}>
            {l}: {fmt(values[i] ?? 0)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function niceStep(raw: number): number {
  if (raw <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}
