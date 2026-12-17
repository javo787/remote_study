import { Search, RotateCcw } from "lucide-react";
import Link from "@/components/ui/Link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";
import { RimCard } from "./RimCard";

/**
 * GET-based filter bar: works without JavaScript, keeps filters in the URL (shareable,
 * back-button friendly) and re-renders the server component with the new searchParams.
 */
export function FilterForm({
  action,
  children,
  applyLabel,
  resetLabel,
  wideActions,
}: {
  action: string;
  children: ReactNode;
  applyLabel: string;
  resetLabel: string;
  /** Give the buttons two columns, for bars where they would otherwise stick out of the card. */
  wideActions?: boolean;
}) {
  return (
    <RimCard pad="sm" className="mb-6">
      <form method="get" action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] lg:items-end">
        {children}
        <div className={cn("flex items-center gap-2 sm:col-span-2", wideActions ? "lg:col-span-2" : "lg:col-span-1")}>
          <Button type="submit" variant="soft" className="flex-1 lg:flex-none">
            <Search className="size-4" aria-hidden="true" />
            {applyLabel}
          </Button>
          <Link
            href={action}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-muted transition hover:bg-raised hover:text-ink"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {resetLabel}
          </Link>
        </div>
      </form>
    </RimCard>
  );
}
