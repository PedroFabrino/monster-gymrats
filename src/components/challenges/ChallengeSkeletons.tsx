import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

function ChallengeCardSkeleton() {
  return (
    <SkeletonCard>
      <Skeleton className="h-3 w-1/3" />
      <Skeleton className="mt-2 h-7 w-3/4" />
      <div className="mt-3 flex gap-1.5">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-28 rounded-full" />
      </div>
      <div className="mt-3 flex justify-between">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-3 w-1/4" />
      </div>
    </SkeletonCard>
  );
}

export function ChallengeListSkeleton({ count = 3 }: { readonly count?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, i) => (
        <ChallengeCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Standings placeholder shown under the already-known challenge overview. */
export function ChallengeStandingsSkeleton() {
  return (
    <SkeletonCard className="flex flex-col gap-4">
      <Skeleton className="h-3 w-1/3" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-4 w-5" />
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-8" />
        </div>
      ))}
    </SkeletonCard>
  );
}

/** Whole-body placeholder used when no preview of the challenge is available. */
export function ChallengeDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1.5">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-32 rounded-full" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-3 w-3/4" />
      <ChallengeStandingsSkeleton />
    </div>
  );
}
