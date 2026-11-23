"use client";

import { ArrowLeft, Camera, Crown, Link2, Plus, Settings, Share2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Club } from "@/types/domain";
import { ChallengeCard } from "@/components/challenges/ChallengeCard";
import { DexBrowser } from "@/components/dex/DexBrowser";
import { TimelineTab } from "@/components/timeline/TimelineTab";
import { buildClubInvitePath, isPhotoMandatory, type ClubDexItem } from "@/domain/club";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberId, clubDetailToDexCells } from "@/state/clubs-state";
import { flavorById } from "@/state/selectors";
import { useUi } from "@/state/UiProvider";
import { useChallengesList } from "@/state/useChallenges";
import { useClubDetail } from "@/state/useClubs";
import { ClubLeaderboard } from "./ClubLeaderboard";

type ClubTab = "timeline" | "leaderboard" | "dex" | "challenges";

const TABS: readonly { readonly value: ClubTab; readonly label: string }[] = [
  { value: "timeline", label: "Timeline" },
  { value: "leaderboard", label: "Leaderboard" },
  { value: "dex", label: "Club Flavor Dex" },
  { value: "challenges", label: "Challenges" },
];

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
      {challengesState.mode === "loading" && (
        <p className="py-6 text-center text-sm text-ink-muted">Loading Challenges...</p>
      )}
      {list.map((c) => (
        <ChallengeCard key={c.id} challenge={c} clubName={club.name} />
      ))}
      {challengesState.mode === "ready" && list.length === 0 && (
        <p className="py-8 text-center text-sm text-ink-muted">No Challenges in this Club yet.</p>
      )}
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
  if (detailState.mode === "loading") {
    return <p className="px-4 pt-8 text-center text-sm text-ink-muted">Loading Club Dex...</p>;
  }
  if (detailState.mode !== "ready") {
    return (
      <p role="alert" className="px-4 pt-8 text-center text-sm text-status-dispute">
        {detailState.mode === "error" ? detailState.message : "Unable to load Club Dex"}
      </p>
    );
  }
  const detail = detailState.data;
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

function ClubTabNav({
  tab,
  onTab,
}: {
  readonly tab: ClubTab;
  readonly onTab: (tab: ClubTab) => void;
}) {
  return (
    <nav className="no-scrollbar mt-3 flex gap-5 overflow-x-auto px-4" role="tablist">
      {TABS.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={tab === t.value}
          onClick={() => onTab(t.value)}
          className={`shrink-0 border-b-2 pb-2.5 text-sm font-semibold transition-colors ${tab === t.value ? "border-volt text-ink" : "border-transparent text-ink-faint hover:text-ink-muted"}`}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function ClubHeaderActions({
  onCopy,
  onWrapped,
  onSettings,
}: {
  readonly onCopy: () => void;
  readonly onWrapped: () => void;
  readonly onSettings: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onCopy}
        className="press flex items-center gap-1.5 rounded-full border border-volt/40 bg-volt/10 px-3 py-1.5 text-xs font-semibold text-volt"
      >
        <Link2 className="h-3.5 w-3.5" /> Invite
      </button>
      <button
        type="button"
        aria-label="Club Wrapped Recap"
        onClick={onWrapped}
        className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-volt"
      >
        <Share2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Club Settings"
        onClick={onSettings}
        className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-ink"
      >
        <Settings className="h-4 w-4" />
      </button>
    </>
  );
}

function ClubHeaderTitle({ club }: { readonly club: Club }) {
  return (
    <div className="min-w-0 flex-1">
      <h1 className="truncate font-display text-2xl font-extrabold uppercase leading-none">
        {club.name}
      </h1>
      <p className="metric mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
        <span>
          {club.memberIds.length} members • Code {club.inviteCode}
        </span>
        {isPhotoMandatory(club) && (
          <span className="inline-flex items-center gap-0.5 text-volt">
            • <Camera className="h-3 w-3" /> Photo required
          </span>
        )}
      </p>
    </div>
  );
}

interface ClubHeaderProps {
  readonly club: Club;
  readonly tab: ClubTab;
  readonly onTab: (tab: ClubTab) => void;
  readonly onCopy: () => void;
  readonly onWrapped: () => void;
  readonly onSettings: () => void;
}

function ClubHeader({ club, tab, onTab, onCopy, onWrapped, onSettings }: ClubHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-hairline/60 bg-void/90 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur-xl">
      <div className="flex items-center gap-2.5 px-4">
        <Link
          href="/clubs"
          aria-label="Back to Clubs"
          className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <ClubHeaderTitle club={club} />
        <ClubHeaderActions onCopy={onCopy} onWrapped={onWrapped} onSettings={onSettings} />
      </div>
      <ClubTabNav tab={tab} onTab={onTab} />
    </header>
  );
}

export function ClubView({ club }: { readonly club: Club }) {
  const { openSheet, showToast } = useUi();
  const [tab, setTab] = useState<ClubTab>("timeline");
  return (
    <>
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
    </>
  );
}
