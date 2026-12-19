import { RimCard } from "./RimCard";
import { Skeleton } from "./Skeleton";

/**
 * What a page body looks like while its data is still being read: a row of figures and two cards.
 * Used as the fallback of a `<Suspense>` around the part of a page that waits for the database, so the page header
 * reaches the screen at once instead of the whole page waiting. (Not a `loading.tsx`: on Next 15.5 that file can leave
 * client navigations stuck — see the note in `ui/Link.tsx`.)
 */
export function OverviewSkeleton({ cards = 3 }: { cards?: 3 | 4 }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <div className={cards === 4 ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"}>
        {Array.from({ length: cards }, (_, i) => (
          <RimCard key={i}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-8 w-16" />
          </RimCard>
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RimCard>
          <Skeleton className="h-48 w-full" />
        </RimCard>
        <RimCard>
          <Skeleton className="h-48 w-full" />
        </RimCard>
      </div>
    </div>
  );
}
