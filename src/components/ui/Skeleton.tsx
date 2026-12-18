import type { ReactNode } from "react";

const SHIMMER =
  "bg-[linear-gradient(90deg,#1C2029_0%,#262B36_50%,#1C2029_100%)] bg-[length:200%_100%] animate-shimmer motion-reduce:animate-none";

/** Decorative placeholder block; size and shape come from className. */
export function Skeleton({ className = "" }: { readonly className?: string }) {
  return <div aria-hidden="true" className={`rounded-md bg-graphite ${SHIMMER} ${className}`} />;
}

const LINE_WIDTHS = ["w-full", "w-11/12", "w-3/4", "w-2/3"] as const;

export function SkeletonLines({
  lines = 2,
  className = "",
}: {
  readonly lines?: number;
  readonly className?: string;
}) {
  return (
    <div aria-hidden="true" className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-3 ${LINE_WIDTHS[i % LINE_WIDTHS.length] ?? "w-full"}`} />
      ))}
    </div>
  );
}

/** A card-shaped container for composing skeleton rows. */
export function SkeletonCard({
  className = "",
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div aria-hidden="true" className={`card p-4 ${className}`}>
      {children}
    </div>
  );
}
