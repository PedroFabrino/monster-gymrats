"use client";

import { Crown, Plus, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import type { Club } from "@/types/domain";
import { ChallengeCard } from "@/components/challenges/ChallengeCard";
import { ChallengeListSkeleton } from "@/components/challenges/ChallengeSkeletons";
import { DexBrowser } from "@/components/dex/DexBrowser";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { TimelineTab } from "@/components/timeline/TimelineTab";
import { buildClubInvitePath, type ClubDetailView, type ClubDexItem } from "@/domain/club";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberId, clubDetailToDexCells } from "@/state/clubs-state";
import { flavorById } from "@/state/selectors";
import { useUi } from "@/state/UiProvider";
import { useChallengesList } from "@/state/useChallenges";
import { useClubDetail } from "@/state/useClubs";
import { ClubLeaderboard } from "./ClubLeaderboard";
import { ClubHeader } from "./ClubHeader";
import { DexSkeleton } from "./ClubSkeletons";
import type { ClubTab } from "./ClubTabNav";
import { useClubExpand } from "./useClubExpand";

function ClubChallenges({ club }: { readonly club: Club }) {
  const { openSheet } = useUi();
  const challengesState = useChallengesList();
  const list =
    challengesState.mode === "ready"
      ? challengesState.data.filter((c) => c.clubId === club.id)
      : [];
  return (
    <div className="flex flex-col gap-3 px-4 pt-4">
      <button
        type="button"
        className="btn-ghost"
        onClick={() => openSheet({ kind: "create_challenge", clubId: club.id })}
      >
        <Plus className="h-4 w-4 text-volt" /> New Club Challenge
      </button>
      {challengesState.mode === "error" && (
        <p role="alert" className="text-center text-xs text-status-dispute">
          {challengesState.message}
        </p>
      )}
      <RevealOnLoad
        loading={challengesState.mode === "loading"}
        skeleton={<ChallengeListSkeleton count={2} />}
        label="Challenges"
      >
        <div className="flex flex-col gap-3">
          {list.map((c) => (
            <ChallengeCard key={c.id} challenge={c} clubName={club.name} />
          ))}
          {challengesState.mode === "ready" && list.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">
              No Challenges in this Club yet.
            </p>
          )}
        </div>
      </RevealOnLoad>
    </div>
  );
}

function DiscovererList({
  items,
  memberName,
}: {
  readonly items: readonly ClubDexItem[];
  readonly memberName: (id: string) => string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="card p-4">
      <h3 className="eyebrow mb-3">First Discoverers &amp; Flavor Champions</h3>
      <ul className="flex flex-col gap-2 text-xs">
        {items.slice(0, 8).map((item) => (
          <li key={item.flavorId} className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold">
              {flavorById(item.flavorId)?.name ?? item.flavorId}
            </span>
            <span className="flex shrink-0 items-center gap-2 text-ink-muted">
              <span className="inline-flex items-center gap-1 text-volt">
                <Sparkles className="h-3 w-3" /> {memberName(item.firstDiscovererId)}
              </span>
              <span className="inline-flex items-center gap-1 text-series-rehab">
                <Crown className="h-3 w-3 fill-current" /> {memberName(item.championId)} (
                {item.championCount})
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClubDexTab({ club }: { readonly club: Club }) {
  const auth = useAuth();
  const detailState = useClubDetail(club.id, "all");
  const meId = activeMemberId({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  if (detailState.mode !== "ready" && detailState.mode !== "loading") {
    return (
      <p role="alert" className="px-4 pt-8 text-center text-sm text-status-dispute">
        {detailState.mode === "error" ? detailState.message : "Unable to load Club Dex"}
      </p>
    );
  }
  const detail = detailState.mode === "ready" ? detailState.data : null;
  return (
    <RevealOnLoad loading={detail === null} skeleton={<DexSkeleton />} label="Club Dex">
      {detail !== null && <ClubDexContent club={club} detail={detail} meId={meId} />}
    </RevealOnLoad>
  );
}

function ClubDexContent({
  club,
  detail,
  meId,
}: {
  readonly club: Club;
  readonly detail: ClubDetailView;
  readonly meId: string;
}) {
  const cells = clubDetailToDexCells(detail, meId);
  const memberName = (id: string) =>
    detail.members.find((m) => m.id === id)?.displayName ?? "Member";
  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      <DexBrowser
        cells={cells}
        clubId={club.id}
        caption="Club Flavor Dex"
        overrideProgress={detail.dexProgress}
        seriesProgress={detail.seriesProgress}
      />
      <DiscovererList items={detail.dexItems} memberName={memberName} />
    </div>
  );
}

function copyInvite(url: string, onDone: (msg: string) => void) {
  if (navigator.clipboard === undefined) {
    onDone(`Invite link: ${url}`);
    return;
  }
  navigator.clipboard.writeText(url).then(
    () => onDone("Invite link copied"),
    () => onDone(`Invite link: ${url}`),
  );
}

export function ClubView({ club }: { readonly club: Club }) {
  const { openSheet, showToast } = useUi();
  const [tab, setTab] = useState<ClubTab>("timeline");
  const rootRef = useRef<HTMLDivElement>(null);
  useClubExpand(club.id, rootRef);
  return (
    <div ref={rootRef} data-club-page className="min-h-full">
      <ClubHeader
        club={club}
        tab={tab}
        onTab={setTab}
        onCopy={() =>
          copyInvite(`${window.location.origin}${buildClubInvitePath(club.inviteCode)}`, showToast)
        }
        onWrapped={() => openSheet({ kind: "wrapped", clubId: club.id, period: "month" })}
        onSettings={() => openSheet({ kind: "club_settings", clubId: club.id })}
      />
      {tab === "timeline" && <TimelineTab club={club} />}
      {tab === "leaderboard" && <ClubLeaderboard club={club} />}
      {tab === "dex" && <ClubDexTab club={club} />}
      {tab === "challenges" && <ClubChallenges club={club} />}
    </div>
  );
}
