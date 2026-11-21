"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ClubView } from "@/components/clubs/ClubView";
import { useClubDetail } from "@/state/useClubs";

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

export default function ClubPage() {
  const params = useParams<{ id: string }>();
  const clubId = typeof params.id === "string" ? params.id : "";
  const detailState = useClubDetail(clubId, "month");

  if (detailState.mode === "loading") {
    return (
      <div className="flex flex-col items-center gap-3 px-6 pt-32 text-center">
        <p className="text-sm text-ink-muted">Loading Club...</p>
      </div>
    );
  }
  if (detailState.mode !== "ready") {
    const message =
      detailState.mode === "error"
        ? detailState.message
        : "Sign in to view this Club or check your invite link.";
    return <ClubNotFound message={message} />;
  }
  return <ClubView key={detailState.data.club.id} club={detailState.data.club} />;
}
