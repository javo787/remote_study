import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const SIZE = { xs: "size-7", sm: "size-9", md: "size-10", lg: "size-12", xl: "size-14" } as const;

export function IconChip({
  children,
  size = "md",
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  size?: keyof typeof SIZE;
  tone?: "neutral" | "accent" | "solid";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full ring-1 transition-colors [&>svg]:size-[46%]",
        SIZE[size],
        tone === "neutral" && "bg-control text-ink-2 ring-line",
        tone === "accent" && "bg-brand-dim text-brand ring-brand/25",
        tone === "solid" && "bg-brand text-[var(--on-primary)] ring-transparent",
        className,
      )}
    >
      {children}
    </span>
  );
}
