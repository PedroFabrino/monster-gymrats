"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Challenge, ChallengeScope } from "@/types/domain";
import { TopBar } from "@/components/shell/TopBar";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useChallengesList } from "@/state/useChallenges";
import { useClubsList } from "@/state/useClubs";
import { useUi } from "@/state/UiProvider";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { SlidingIndicator } from "@/components/ui/SlidingIndicator";
import { ChallengeCard } from "./ChallengeCard";
import { ChallengeListSkeleton } from "./ChallengeSkeletons";

const TABS: readonly { readonly value: ChallengeScope; readonly label: string }[] = [
  { value: "club", label: "Club" },
  { value: "community", label: "Community" },
];

function ChallengeTabBar({
  tab,
  onTab,
  onNew,
}: {
  readonly tab: ChallengeScope;
  readonly onTab: (next: ChallengeScope) => void;
  readonly onNew: () => void;
}) {
  return (
    <div
      className="relative mt-3 flex rounded-xl border border-hairline bg-void p-1"
      role="tablist"
    >
      <SlidingIndicator index={TABS.findIndex((t) => t.value === tab)} count={TABS.length + 1} />
      {TABS.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={tab === t.value}
          onClick={() => onTab(t.value)}
          className={`relative flex-1 rounded-lg py-2 text-xs font-semibold transition-colors motion-reduce:transition-none ${tab === t.value ? "text-ink" : "text-ink-faint hover:text-ink-muted"}`}
        >
          {t.label}
        </button>
      ))}
      <button
        type="button"
        onClick={onNew}
        className="relative flex flex-1 items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold text-volt hover:bg-volt/10"
      >
        <Plus className="h-3.5 w-3.5" /> New
      </button>
    </div>
  );
}

function ChallengesListBody({
  challenges,
  clubNames,
  loading,
  error,
}: {
  readonly challenges: readonly Challenge[];
  readonly clubNames: ReadonlyMap<string, string>;
  readonly loading: boolean;
  readonly error: string | null;
}) {
  if (error !== null) {
    return (
      <p role="alert" className="text-center text-xs text-status-dispute">
        {error}
      </p>
    );
  }
  return (
    <RevealOnLoad loading={loading} skeleton={<ChallengeListSkeleton />} label="Challenges">
      {challenges.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          No Challenges here yet. Start one!
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {challenges.map((c) => (
            <ChallengeCard
              key={c.id}
              challenge={c}
              clubName={c.clubId === null ? undefined : clubNames.get(c.clubId)}
            />
          ))}
        </div>
      )}
    </RevealOnLoad>
  );
}

function useChallengesHubModel(tab: ChallengeScope) {
  const auth = useAuth();
  const challengesState = useChallengesList();
  const clubsState = useClubsList();
  const meId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const clubs = clubsState.mode === "ready" ? clubsState.data : [];
  const clubNames = new Map(clubs.map((c) => [c.id, c.name]));
  const myClubIds = new Set(clubs.filter((c) => c.memberIds.includes(meId)).map((c) => c.id));
  const raw = challengesState.mode === "ready" ? challengesState.data : [];
  const challenges = raw
    .filter(
      (c) =>
        c.scope === tab && (tab === "community" || (c.clubId !== null && myClubIds.has(c.clubId))),
    )
    .toSorted((a, b) => Number(b.joined) - Number(a.joined) || a.endsAt.localeCompare(b.endsAt));
  return {
    challenges,
    clubNames,
    loading:
      challengesState.mode === "loading" || (tab === "club" && clubsState.mode === "loading"),
    error: challengesState.mode === "error" ? challengesState.message : null,
  };
}

function resolveInitialChallengeSheet(
  initialRecapId: string | null,
  initialChallengeId: string | null,
): {
  readonly key: string;
  readonly sheet:
    | { readonly kind: "challenge_recap"; readonly challengeId: string }
    | { readonly kind: "challenge"; readonly challengeId: string };
} | null {
  if (initialRecapId !== null && initialRecapId.length > 0) {
    return {
      key: `recap:${initialRecapId}`,
      sheet: { kind: "challenge_recap", challengeId: initialRecapId },
    };
  }
  if (initialChallengeId !== null && initialChallengeId.length > 0) {
    return {
      key: `challenge:${initialChallengeId}`,
      sheet: { kind: "challenge", challengeId: initialChallengeId },
    };
  }
  return null;
}

export function ChallengesHub({
  initialRecapId = null,
  initialChallengeId = null,
}: {
  readonly initialRecapId?: string | null;
  readonly initialChallengeId?: string | null;
} = {}) {
  const { openSheet } = useUi();
  const [tab, setTab] = useState<ChallengeScope>("club");
  const model = useChallengesHubModel(tab);
  const openedTargetRef = useRef<string | null>(null);

  useEffect(() => {
    const target = resolveInitialChallengeSheet(initialRecapId, initialChallengeId);
    if (target !== null && openedTargetRef.current !== target.key) {
      openedTargetRef.current = target.key;
      openSheet(target.sheet);
    }
  }, [initialChallengeId, initialRecapId, openSheet]);

  return (
    <>
      <TopBar title="Challenges">
        <ChallengeTabBar
          tab={tab}
          onTab={setTab}
          onNew={() => openSheet({ kind: "create_challenge", clubId: null })}
        />
      </TopBar>
      <div className="flex flex-col gap-3 px-4 pt-4">
        <p className="text-xs text-ink-muted">
          {tab === "club"
            ? "Private competitions inside your Clubs."
            : "Open to every Monster Rat. Climb the global board."}
        </p>
        <ChallengesListBody {...model} />
      </div>
    </>
  );
}
