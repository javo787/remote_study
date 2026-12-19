import { RimCard } from "@/components/ui/RimCard";
import { Skeleton } from "@/components/ui/Skeleton";

/** Shown at once while a teacher page reads its data, so a slow connection sees the page frame instead of a blank screen. */
export default function TeacherLoading() {
  return (
    <div role="status" aria-busy="true">
      <div className="mb-6 sm:mb-8">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <RimCard key={i}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-8 w-16" />
          </RimCard>
        ))}
      </div>
      <RimCard className="mt-6">
        <Skeleton className="h-48 w-full" />
      </RimCard>
    </div>
  );
}
