import { CircleCheck, ClipboardList, Radio } from "lucide-react";
import { cn } from "@/lib/cn";
import type { CalendarEventDto } from "@/server/dal/calendar.dal";

export const EVENT_STYLE = {
  session: "bg-brand-dim text-brand-ink border-brand",
  assignment: "bg-[var(--st-warn-bg)] text-[var(--st-warn-fg)] border-[var(--st-warn-fg)]",
  lesson: "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)] border-[var(--st-ok-fg)]",
} as const;

export const EVENT_ICON = { session: Radio, assignment: ClipboardList, lesson: CircleCheck } as const;

/** Small icon + colour pair so event kind is never conveyed by colour alone. */
export function EventIcon({ kind, className }: { kind: CalendarEventDto["kind"]; className?: string }) {
  const Icon = EVENT_ICON[kind];
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden="true" />;
}
