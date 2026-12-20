import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";

const ICON_BTN = "inline-flex size-10 items-center justify-center rounded-xl text-ink-2 ring-1 ring-line transition hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand";

/**
 * Where we are and how to move. On a phone the title gets a row of its own and the controls the next one; every
 * control is at least 40 px, big enough for a thumb. The period changes are plain links: they work without JavaScript
 * and the address always says what is on the screen, so a page can be shared or reloaded.
 */
export function CalendarToolbar({
  title,
  prevHref,
  nextHref,
  todayHref,
  views,
  labels,
}: {
  title: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  views: Array<{ key: string; label: string; href: string; active: boolean }>;
  labels: { prev: string; next: string; today: string; views: string };
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 border-b border-line/70 p-4 sm:px-6">
      <h2 className="order-1 min-w-0 text-base font-semibold text-ink sm:order-2 sm:text-lg" aria-live="polite">
        {title}
      </h2>
      <div className="order-2 flex items-center gap-2 sm:order-1">
        <Link href={prevHref} aria-label={labels.prev} className={ICON_BTN}>
          <ChevronLeft className="size-4 flip-rtl" aria-hidden="true" />
        </Link>
        <Link href={nextHref} aria-label={labels.next} className={ICON_BTN}>
          <ChevronRight className="size-4 flip-rtl" aria-hidden="true" />
        </Link>
        <Link href={todayHref} className="inline-flex h-10 items-center rounded-xl px-3.5 text-sm font-semibold text-ink-2 ring-1 ring-line transition hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
          {labels.today}
        </Link>
      </div>
      <div className="order-3 inline-flex gap-1 rounded-xl bg-raised p-1" role="group" aria-label={labels.views}>
        {views.map((v) => (
          <Link
            key={v.key}
            href={v.href}
            aria-current={v.active ? "true" : undefined}
            className={cn("rounded-lg px-4 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand", v.active ? "bg-surface text-brand-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
          >
            {v.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
