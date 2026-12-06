import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { CATALOGUE_GRID_CLASS } from "./grid";

/**
 * A quiz card that hasn't arrived yet: the same frame, cover and rows as `QuizCard`, so the
 * real card lands in the space the skeleton took. Static, like the card's own layout — when the
 * card changes, change this beside it (docs/development/loading-states.md §2.1).
 */
function QuizCardSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card dark:border-foreground/15">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-5 w-11/12" />
        <Skeleton className="h-5 w-3/5" />
        <div className="mt-auto flex items-center gap-2 pt-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="ml-auto h-6 w-6 rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** A page of skeleton cards in the catalogue's grid (the same grid classes as the real one). */
export function QuizGridSkeleton({ count }: { count: number }) {
  return (
    <SkeletonGroup label="Loading quizzes" className={CATALOGUE_GRID_CLASS}>
      {Array.from({ length: count }, (_, i) => (
        <QuizCardSkeleton key={i} />
      ))}
    </SkeletonGroup>
  );
}
