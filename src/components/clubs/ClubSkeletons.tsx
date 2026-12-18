import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

function ClubCardSkeleton() {
  return (
    <SkeletonCard>
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="mt-2 h-3 w-1/2" />
      <div className="mt-4 flex items-center justify-between">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-1/4" />
      </div>
    </SkeletonCard>
  );
}

export function ClubListSkeleton({ count = 3 }: { readonly count?: number }) {
  return (
    <div className="flex flex-col gap-3 pt-2">
      {Array.from({ length: count }, (_, i) => (
        <ClubCardSkeleton key={i} />
      ))}
    </div>
  );
}

function TimelineItemSkeleton() {
  return (
    <SkeletonCard>
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      </div>
      <Skeleton className="mt-3 h-40 w-full rounded-xl" />
    </SkeletonCard>
  );
}

export function TimelineSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 pt-3">
      <Skeleton className="h-8 w-2/3 rounded-full" />
      {[0, 1, 2].map((i) => (
        <TimelineItemSkeleton key={i} />
      ))}
    </div>
  );
}

function LeaderboardRowSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className="h-4 w-5" />
      <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-8" />
    </div>
  );
}

export function LeaderboardSkeleton() {
  return (
    <SkeletonCard className="flex flex-col gap-4">
      {[0, 1, 2, 3, 4].map((i) => (
        <LeaderboardRowSkeleton key={i} />
      ))}
    </SkeletonCard>
  );
}

export function DexSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      <Skeleton className="h-3 w-full rounded-full" />
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="aspect-square rounded-xl" />
        ))}
      </div>
    </div>
  );
}
