import { CircleCheck, ClipboardList, Radio } from "lucide-react";
import { cn } from "@/lib/cn";
import type { EventState } from "@/lib/calendar";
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

/**
 * How the state shows on an event: finished things step back, a live class stands out, work that is late is red and work
 * that is done is quiet. Always paired with a text label (see StateLabel) so it is not colour alone.
 */
export function stateClass(state: EventState): string {
  switch (state) {
    case "past":
    case "done":
      return "opacity-60";
    case "live":
      return "ring-2 ring-[var(--bad)] ring-offset-1 ring-offset-surface";
    case "overdue":
      return "border-[var(--bad)] bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]";
    case "redo":
      return "ring-1 ring-brand";
    default:
      return "";
  }
}

const TONE: Partial<Record<EventState, string>> = {
  live: "bg-[var(--bad)] text-white",
  overdue: "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]",
  redo: "bg-brand-dim text-brand-ink",
  done: "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]",
  past: "bg-raised text-muted",
};

/** The word for a state ("Live now", "Overdue", ...). Nothing is shown for an ordinary upcoming event. */
export function StateLabel({ state, text }: { state: EventState; text: string | undefined }) {
  if (!text || !TONE[state]) return null;
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", TONE[state])}>{text}</span>;
}
