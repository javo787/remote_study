import { ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CalendarCheck } from "@/server/dal/calendar.dal";
import type { Locale } from "@/types";

/** The words for a lesson's check in the calendar: what the teacher or the student should know at a glance. */
export function checkLabel(check: CalendarCheck, locale: Locale): string {
  const c = getDictionary(locale).check.calendar;
  if (check.kind === "class") {
    if (check.status === "draft") return c.draft;
    return `${check.status === "closed" ? c.closed : c.open}: ${check.finished}/${check.enrolled}${check.average !== null ? ` · ${check.average}%` : ""}`;
  }
  if (check.state === "finished") return fmt(c.done, { n: check.percent ?? 0 });
  return check.state === "inProgress" ? c.resume : c.take;
}

/** A small mark on a lesson's chip when it has a check; the words are for screen readers and the tooltip. */
export function CheckMark({ check, locale, className }: { check: CalendarCheck; locale: Locale; className?: string }) {
  return <ClipboardCheck role="img" aria-label={checkLabel(check, locale)} className={className} />;
}

/** The check as a line of words, for places with room for them (the phone's agenda, the upcoming list). */
export function CheckLine({ check, locale, className }: { check: CalendarCheck; locale: Locale; className?: string }) {
  return (
    <span className={cn("flex items-center gap-1.5 text-xs font-medium", className)}>
      <ClipboardCheck className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{checkLabel(check, locale)}</span>
    </span>
  );
}
