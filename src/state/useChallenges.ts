"use client";

import { useCallback } from "react";
import { FLAVORS } from "@/data/flavors";
import { ME_ID } from "@/data/mock-data";
import { RIVAL_CLUBS, RIVAL_PLAYERS } from "@/data/social-seed";
import {
  assembleChallengeDetailProjection,
  type ChallengeClubStanding,
  type ChallengeDetailView,
  type ChallengeIndividualStanding,
} from "@/domain/challenge";
import type { Challenge } from "@/types/domain";
import {
  materializeLoadState,
  resolvePersonalGate,
  type AnalyticsLoadState,
} from "./analytics-state";
import type { AppState } from "./app-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import { useChallengeGateway, useChallengeInvalidation } from "./ClubGatewayProvider";
import { challengeCheckIns, myClubs } from "./selectors";
import { useGatewayFetch } from "./useGatewayFetch";

function buildPreviewClubStandings(input: {
  readonly baseStandings: readonly ChallengeClubStanding[];
  readonly mode: "total" | "average";
}): readonly ChallengeClubStanding[] {
  const rivalClubs: readonly ChallengeClubStanding[] = RIVAL_CLUBS.map((r) => ({
    clubId: r.id,
    name: r.name,
    memberCount: r.members,
    totalPoints: r.points,
    totalCans: r.points,
    averagePoints: Math.round((r.points / Math.max(1, r.members)) * 10) / 10,
    rank: 0,
  }));
  return [...input.baseStandings, ...rivalClubs]
    .toSorted((a, b) =>
      input.mode === "average"
        ? b.averagePoints - a.averagePoints ||
          b.totalPoints - a.totalPoints ||
          a.clubId.localeCompare(b.clubId)
        : b.totalPoints - a.totalPoints || a.clubId.localeCompare(b.clubId),
    )
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

function mergeCommunityRivalStandings(
  state: AppState,
  challenge: Challenge,
  base: ChallengeDetailView,
): ChallengeDetailView {
  const rivalIndividuals: readonly ChallengeIndividualStanding[] = RIVAL_PLAYERS.map((p) => ({
    memberId: p.id,
    displayName: p.name,
    handle: p.name,
    avatarColor: "#64748B",
    avatarUrl: null,
    points: p.points,
    cans: p.points,
    cappedOut: 0,
    unlockedFlavors: 0,
    rank: 0,
    isPreviewRival: true,
  }));
  const mergedIndividuals = [...base.individualStandings, ...rivalIndividuals]
    .toSorted((a, b) => b.points - a.points || a.memberId.localeCompare(b.memberId))
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  return {
    ...base,
    enrolledClubIds: myClubs(state).map((c) => c.id),
    individualStandings: mergedIndividuals,
    clubTotalStandings: buildPreviewClubStandings({
      baseStandings: base.clubTotalStandings,
      mode: "total",
    }),
    clubAverageStandings: buildPreviewClubStandings({
      baseStandings: base.clubAverageStandings,
      mode: "average",
    }),
  };
}

/** Projects a seeded preview Challenge into ChallengeDetailView using Member timezones cleanly. */
export function previewChallengeDetail(state: AppState, challenge: Challenge): ChallengeDetailView {
  const checkIns = challengeCheckIns(state, challenge.id);
  const participantIds = new Set<string>(
    challenge.scope === "club"
      ? (state.clubs.find((c) => c.id === challenge.clubId)?.memberIds ?? [])
      : [...checkIns.map((c) => c.memberId), ...(challenge.joined ? [ME_ID] : [])],
  );
  const viewerTz = state.members.find((m) => m.id === ME_ID)?.timezone;
  const base = assembleChallengeDetailProjection({
    challenge,
    participantMembers: state.members.filter((m) => participantIds.has(m.id)),
    enrolledClubs: challenge.scope === "community" ? myClubs(state) : [],
    checkIns,
    flavors: FLAVORS,
    viewerMemberId: ME_ID,
    viewerTimezone: viewerTz,
    nowIso: state.nowIso,
  });
  return challenge.scope === "community"
    ? mergeCommunityRivalStandings(state, challenge, base)
    : base;
}

/** Loads visible Club and Community Challenges for signed-in Members, or preview Challenges. */
export function useChallengesList(): AnalyticsLoadState<readonly Challenge[]> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useChallengeGateway();
  const { challengeRevision } = useChallengeInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: true,
  });
  const resourceKey = `challenges:${auth.user?.id ?? ""}`;
  const requestKey = `${resourceKey}:${challengeRevision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.listChallenges(signal);
      return res.ok ? { ok: true as const, data: res.challenges } : res;
    },
    [gateway],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading Challenges",
    fetchFn,
  });
  if (gate === "preview") return { mode: "ready", data: state.challenges };
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}

/** Loads Challenge rules, standings (Individual and Club Total/Avg), and Dex unlocks. */
export function useChallengeDetail(
  challengeId: string | null,
): AnalyticsLoadState<ChallengeDetailView> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useChallengeGateway();
  const { challengeRevision } = useChallengeInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: challengeId !== null && challengeId.length > 0,
  });
  const resourceKey = `challenge:${auth.user?.id ?? ""}:${challengeId ?? ""}`;
  const requestKey = `${resourceKey}:${challengeRevision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getChallengeDetail(challengeId ?? "", signal);
      return res.ok ? { ok: true as const, data: res.detail } : res;
    },
    [gateway, challengeId],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading Challenge details",
    fetchFn,
  });

  if (gate === "preview") {
    const local = state.challenges.find((c) => c.id === challengeId);
    if (local === undefined) return { mode: "error", message: "Challenge was not found" };
    return { mode: "ready", data: previewChallengeDetail(state, local) };
  }
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}
