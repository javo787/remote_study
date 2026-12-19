import { RimCard } from "@/components/ui/RimCard";
import { Skeleton } from "@/components/ui/Skeleton";

/** Same shape as the real thing, so nothing jumps when it arrives. */
export function TodaySkeleton() {
  return (
    <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" role="status" aria-busy="true">
      <RimCard>
        <Skeleton className="h-6 w-28" />
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-2xl" />
          ))}
        </div>
      </RimCard>
      <Skeleton className="h-40 w-full rounded-3xl" />
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-3xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    </div>
  );
}

/** Shown at once while any student page is being read on the server (navigation feels instant). */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-40 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
