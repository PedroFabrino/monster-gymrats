"use client";

import { ArrowRight, Globe2, KeyRound, Mail, Plus } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect } from "react";
import { TopBar } from "@/components/shell/TopBar";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { daysUntil } from "@/domain/time";
import { useAuth } from "@/state/AuthProvider";
import { useNowIso } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";
import { useChallengesList } from "@/state/useChallenges";
import { useClubsList } from "@/state/useClubs";
import { ClubCard } from "./ClubCard";
import { ClubListSkeleton } from "./ClubSkeletons";
import { useClubTransition } from "./ClubTransitionProvider";

function CommunityBanner() {
  const nowIso = useNowIso();
  const { openSheet } = useUi();
  const challengesState = useChallengesList();
  const challenges = challengesState.mode === "ready" ? challengesState.data : [];
  const featured =
    challenges.find((c) => c.id === "g-dex-2026") ??
    challenges.find((c) => c.scope === "community");
  if (featured === undefined) return null;
  return (
    <button
      type="button"
      onClick={() => openSheet({ kind: "challenge", challengeId: featured.id, preview: featured })}
      className="press relative w-full overflow-hidden rounded-2xl border border-volt/30 bg-gradient-to-br from-[#1B2A05] via-carbon to-carbon p-4 text-left"
    >
      <div className="absolute -right-6 -top-10 h-36 w-36 rounded-full bg-volt/20 blur-3xl" />
      <span className="eyebrow flex items-center gap-1.5 !text-volt">
        <Globe2 className="h-3.5 w-3.5" /> Community Challenge
      </span>
      <h2 className="mt-1 font-display text-3xl font-extrabold uppercase leading-none">
        {featured.name}
      </h2>
      <p className="metric mt-2 text-xs text-ink-muted">
        {featured.playerCount.toLocaleString("en-US")} players • Ends in{" "}
        {daysUntil(nowIso, featured.endsAt)}d
      </p>
      <span className="mt-3 inline-flex items-center gap-1 rounded-lg bg-volt px-3 py-1.5 font-display text-sm font-bold uppercase text-void">
        View standings <ArrowRight className="h-4 w-4" />
      </span>
    </button>
  );
}

function ClubActions() {
  const { openSheet } = useUi();
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        className="btn-ghost"
        onClick={() => openSheet({ kind: "create_club" })}
      >
        <Plus className="h-4 w-4 text-volt" /> Create Club
      </button>
      <button type="button" className="btn-ghost" onClick={() => openSheet({ kind: "join_club" })}>
        <KeyRound className="h-4 w-4 text-volt" /> Join by Code
      </button>
    </div>
  );
}

function ClubsListBody() {
  const clubsState = useClubsList();
  if (clubsState.mode === "error") {
    return (
      <p
        role="alert"
        className="rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute"
      >
        {clubsState.message}
      </p>
    );
  }
  const clubs = clubsState.mode === "ready" ? clubsState.data : [];
  return (
    <RevealOnLoad
      loading={clubsState.mode === "loading"}
      skeleton={<ClubListSkeleton />}
      label="Clubs"
    >
      <div className="flex items-center justify-between pt-2">
        <h2 className="eyebrow">Your Clubs • {clubs.length}</h2>
      </div>
      {clubs.length === 0 ? (
        <p className="card p-5 text-center text-sm text-ink-muted">
          No Clubs joined yet. Create one or join with a friend&apos;s invite code.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {clubs.map((club) => (
            <ClubCard key={club.id} club={club} />
          ))}
        </div>
      )}
    </RevealOnLoad>
  );
}

/** Restores the list scroll position after the Club screen collapsed back into its card. */
function useRestoreListScroll(): void {
  const { consumeRestore } = useClubTransition();
  useLayoutEffect(() => {
    const top = consumeRestore();
    if (top === null) return;
    const main = document.querySelector("main");
    if (main !== null) main.scrollTop = top;
  }, [consumeRestore]);
}

export function ClubsHome() {
  const auth = useAuth();
  useRestoreListScroll();
  return (
    <>
      <TopBar />
      <div className="flex flex-col gap-4 px-4 pt-4">
        <ClubActions />
        <CommunityBanner />
        <ClubsListBody />
        {!auth.configured && (
          <Link
            href="/join/night-shift"
            className="flex items-center gap-3 rounded-2xl border border-dashed border-hairline p-4 text-sm text-ink-muted transition-colors hover:border-volt/40 hover:text-ink"
          >
            <Mail className="h-5 w-5 text-series-ultra" />
            <span className="flex-1">Preview the friend invite and onboarding flow</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </>
  );
}
