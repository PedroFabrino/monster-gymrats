"use client";

import { Camera, ChevronRight, Crown, Users } from "lucide-react";
import Link from "next/link";
import { useRef, type MouseEvent } from "react";
import type { Club, Member } from "@/types/domain";
import { AvatarStack } from "@/components/ui/Avatar";
import { ProgressBar } from "@/components/ui/Progress";
import { isPhotoMandatory } from "@/domain/club";
import type { DexProgress } from "@/domain/dex";
import { dayKey } from "@/domain/time";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { previewClubDetail } from "@/state/clubs-state";
import { useTodayKey } from "@/state/hooks";
import { isPlainLeftClick } from "./club-transition";
import { useClubTransition } from "./ClubTransitionProvider";

function ClubDexBar({ dex }: { readonly dex: DexProgress }) {
  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="eyebrow !text-[10px]">Club Flavor Dex</span>
        <span className="metric text-ink-muted">
          {dex.unlocked} / {dex.total} Flavors • {dex.pct}%
        </span>
      </div>
      <ProgressBar pct={dex.pct} />
    </div>
  );
}

function ClubMetricsRow({
  members,
  memberCount,
  today,
}: {
  readonly members: readonly Member[];
  readonly memberCount: number;
  readonly today: number;
}) {
  return (
    <div className="mt-4 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <AvatarStack members={members} />
        <span className="metric text-xs text-ink-faint">{memberCount}</span>
      </div>
      <div className="text-right">
        <p className="metric text-xl font-bold text-volt">{today}</p>
        <p className="text-[10px] uppercase tracking-wider text-ink-faint">cans today</p>
      </div>
    </div>
  );
}

function LiveClubSummary({ club }: { readonly club: Club }) {
  return (
    <div className="metric mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
      <span className="inline-flex items-center gap-1.5">
        <Users className="h-3.5 w-3.5 text-volt" />
        {club.memberIds.length} member{club.memberIds.length === 1 ? "" : "s"} • Code{" "}
        {club.inviteCode}
      </span>
      <span className="inline-flex items-center gap-1 text-volt">
        <Camera className="h-3.5 w-3.5" />
        {isPhotoMandatory(club) ? "Photo mandatory" : "Photo optional"}
      </span>
    </div>
  );
}

function PreviewClubSummary({ club }: { readonly club: Club }) {
  const { state } = useAppState();
  const previewToday = useTodayKey();
  const detail = previewClubDetail(state, club, "month");
  const today = detail.checkIns.filter(
    (c) => c.status !== "voided" && dayKey(c.consumedAt, "America/Sao_Paulo") === previewToday,
  ).length;
  const top = detail.leaderboard[0];
  const leader =
    top === undefined || top.count === 0
      ? undefined
      : detail.members.find((m) => m.id === top.memberId);

  return (
    <>
      <ClubMetricsRow members={detail.members} memberCount={club.memberIds.length} today={today} />
      {leader !== undefined && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <Crown className="h-3.5 w-3.5 text-series-rehab" />
          Monthly leader <span className="font-semibold text-ink">{leader.displayName}</span>
          <span className="metric text-ink-faint">• {top?.count ?? 0} cans</span>
        </p>
      )}
      <ClubDexBar dex={detail.dexProgress} />
    </>
  );
}

export function ClubCard({ club }: { readonly club: Club }) {
  const auth = useAuth();
  const { begin } = useClubTransition();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || !isPlainLeftClick(event)) return;
    begin(club.id, { card: event.currentTarget, title: titleRef.current });
  };
  return (
    <Link
      href={`/clubs/${club.id}`}
      onClick={onClick}
      className="card group block p-4 transition-all hover:-translate-y-0.5 hover:border-volt/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            ref={titleRef}
            data-club-title
            className="truncate font-display text-2xl font-bold uppercase tracking-tight"
          >
            {club.name}
          </h3>
          <p className="truncate text-xs text-ink-muted">{club.tagline}</p>
        </div>
        <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-volt" />
      </div>
      {auth.configured ? <LiveClubSummary club={club} /> : <PreviewClubSummary club={club} />}
    </Link>
  );
}
