import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-shimmer rounded-xl bg-[length:200%_100%] bg-gradient-to-r from-raised via-line/60 to-raised", className)}
    />
  );
}
