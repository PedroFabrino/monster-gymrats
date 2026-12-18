"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ClubView } from "@/components/clubs/ClubView";
import { Skeleton } from "@/components/ui/Skeleton";
import { useClubDetail, useClubsList } from "@/state/useClubs";
import { resolveClubPage } from "./club-page-state";

function ClubNotFound({ message }: { readonly message: string }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 pt-32 text-center">
      <h1 className="font-display text-3xl font-extrabold uppercase">Club not found</h1>
      <p className="text-sm text-ink-muted">{message}</p>
      <Link href="/clubs" className="btn-primary">
        Back to Clubs
      </Link>
    </div>
  );
}

function ClubHeaderSkeleton() {
  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),12px)]" aria-busy="true">
      <div className="flex items-center gap-2.5">
        <Link
          href="/clubs"
          aria-label="Back to Clubs"
          className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1 space-y-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
    </div>
  );
}

export default function ClubPage() {
  const params = useParams<{ id: string }>();
  const clubId = typeof params.id === "string" ? params.id : "";
  const clubsState = useClubsList();
  const detailState = useClubDetail(clubId, "month");
  const listed =
    clubsState.mode === "ready" ? clubsState.data.find((c) => c.id === clubId) : undefined;
  const page = resolveClubPage({ listed, detailState });

  if (page.kind === "view") return <ClubView key={page.club.id} club={page.club} />;
  if (page.kind === "loading") return <ClubHeaderSkeleton />;
  return <ClubNotFound message={page.message} />;
}
