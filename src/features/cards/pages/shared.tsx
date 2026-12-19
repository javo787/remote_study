import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ForbiddenError, NotFoundError } from "@/server/errors";

/** For pages: somebody else's or a missing deck is simply "not found". */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

const TONE = {
  neutral: "text-ink",
  ok: "text-[var(--st-ok-fg)]",
  info: "text-[var(--st-info-fg)]",
  warn: "text-[var(--st-warn-fg)]",
  bad: "text-[var(--st-bad-fg)]",
} as const;

/** A number with its name, for the strip of totals above a table. */
export function StatTile({ label, value, tone = "neutral" }: { label: string; value: ReactNode; tone?: keyof typeof TONE }) {
  return (
    <div className="rim-card p-4">
      <p className={cn("text-2xl font-semibold tabular-nums", TONE[tone])}>{value}</p>
      <p className="mt-0.5 text-xs font-medium text-muted">{label}</p>
    </div>
  );
}
