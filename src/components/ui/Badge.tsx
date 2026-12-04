import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Tone = "ok" | "warn" | "info" | "bad" | "neutral" | "brand";

const TONE: Record<Tone, string> = {
  ok: "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]",
  warn: "bg-[var(--st-warn-bg)] text-[var(--st-warn-fg)]",
  info: "bg-[var(--st-info-bg)] text-[var(--st-info-fg)]",
  bad: "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]",
  neutral: "bg-[var(--st-neutral-bg)] text-[var(--st-neutral-fg)]",
  brand: "bg-brand-dim text-brand-ink",
};

export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold leading-none", TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Map any domain status to a tone so every table colours statuses the same way. */
export const STATUS_TONE: Record<string, Tone> = {
  published: "ok",
  completed: "ok",
  paid: "ok",
  active: "ok",
  verified: "ok",
  issued: "ok",
  scheduled: "info",
  inProgress: "info",
  processing: "info",
  open: "info",
  live: "brand",
  pending: "warn",
  unverified: "warn",
  draft: "neutral",
  notStarted: "neutral",
  archived: "neutral",
  ended: "neutral",
  closed: "neutral",
  hidden: "neutral",
  rejected: "bad",
  failed: "bad",
  suspended: "bad",
  revoked: "bad",
  cancelled: "bad",
  refunded: "warn",
};
