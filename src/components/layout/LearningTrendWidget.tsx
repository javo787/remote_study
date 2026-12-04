import { TrendingUp } from "lucide-react";
import { RimCard } from "@/components/ui/RimCard";

/** Sidebar sparkline: lessons finished per day over the last week. */
export function LearningTrendWidget({ title, values, caption }: { title: string; values: number[]; caption: string }) {
  const w = 180;
  const h = 56;
  const max = Math.max(1, ...values);
  const step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 6 - (v / max) * (h - 14)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w},${h} L0,${h} Z`;

  return (
    <RimCard pad="sm" className="!rounded-2xl">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold text-white">{title}</p>
        <TrendingUp className="size-4 text-brand" aria-hidden="true" />
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-14 w-full rtl:-scale-x-100" role="img" aria-label={caption} preserveAspectRatio="none">
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#ff8a00" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ff8a00" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#trend-fill)" />
        <path d={line} fill="none" stroke="#ff8a00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="mt-1 text-xs text-white/60">{caption}</p>
    </RimCard>
  );
}
