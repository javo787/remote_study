import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

export function Rating({ value, count, className, size = 14 }: { value: number; count?: string; className?: string; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-semibold text-ink", className)}>
      {value > 0 ? value.toFixed(1) : "–"}
      <Star width={size} height={size} className="fill-[#f5a524] text-[#f5a524]" aria-hidden="true" />
      {count && <span className="font-normal text-muted">({count})</span>}
    </span>
  );
}

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} role="img" aria-label={`${value} / 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} width={14} height={14} className={i < value ? "fill-[#f5a524] text-[#f5a524]" : "text-line"} aria-hidden="true" />
      ))}
    </span>
  );
}
