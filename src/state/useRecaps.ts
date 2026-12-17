"use client";

import { useCallback, useMemo } from "react";
import { FLAVORS } from "@/data/flavors";
import { ME_ID } from "@/data/mock-data";
import { buildChallengeRecap, type ChallengeRecapCard } from "@/domain/challenge-recap";
import {
  buildClubWrappedRecap,
  buildPersonalWrappedRecap,
  type WrappedPeriod,
  type WrappedRecapCard,
  type WrappedScope,
} from "@/domain/recap";
import {
  materializeLoadState,
  resolvePersonalGate,
  type AnalyticsLoadState,
} from "./analytics-state";
import type { AppState } from "./app-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import { useChallengeInvalidation, useClubInvalidation } from "./ClubGatewayProvider";
import { useRecapGateway } from "./NotificationGatewayProvider";
import { challengeCheckIns, clubCheckIns, me, myCheckIns, myClubs } from "./selectors";
import { previewChallengeDetail } from "./useChallenges";
import { useGatewayFetch } from "./useGatewayFetch";

function buildPreviewWrapped(
  state: AppState,
  query: {
    readonly scope: WrappedScope;
    readonly period: WrappedPeriod;
    readonly clubId?: string | null;
  },
): WrappedRecapCard | null {
  if (query.scope === "club") {
    const club = state.clubs.find((c) => c.id === query.clubId);
    if (club === undefined) return null;
    const memberSet = new Set(club.memberIds);
    return buildClubWrappedRecap({
      club,
      members: state.members.filter((m) => memberSet.has(m.id)),
      period: query.period,
      nowIso: state.nowIso,
      checkIns: clubCheckIns(state, club.id),
      flavors: FLAVORS,
    });
  }
  const clubs = myClubs(state);
  return buildPersonalWrappedRecap({
    member: me(state),
    period: query.period,
    nowIso: state.nowIso,
    checkIns: myCheckIns(state),
    clubDetails: clubs.map((club) => ({ club, checkIns: clubCheckIns(state, club.id) })),
    flavors: FLAVORS,
  });
}

function buildPreviewChallengeRecap(
  state: AppState,
  challengeId: string,
): ChallengeRecapCard | null {
  const challenge = state.challenges.find((c) => c.id === challengeId);
  if (challenge === undefined) return null;
  const detail = previewChallengeDetail(state, challenge);
  const checkIns = challengeCheckIns(state, challenge.id);
  const participantIds = new Set(detail.individualStandings.map((r) => r.memberId));
  const clubName = state.clubs.find((c) => c.id === challenge.clubId)?.name ?? null;
  return buildChallengeRecap({
    detail,
    checkIns,
    participants: state.members.filter((m) => participantIds.has(m.id)),
    flavors: FLAVORS,
    clubName,
    viewerMemberId: ME_ID,
    nowIso: state.nowIso,
  });
}

function resolveWrappedGateAndKey(input: {
  readonly authStatus: ReturnType<typeof useAuth>["status"];
  readonly configured: boolean;
  readonly userId: string | undefined;
  readonly scope: WrappedScope;
  readonly period: WrappedPeriod;
  readonly clubId: string | null | undefined;
  readonly revision: number;
}) {
  const enabled = input.scope === "personal" || Boolean(input.clubId);
  const resourceKey = `wrapped:${input.userId ?? ""}:${input.scope}:${input.period}:${input.clubId ?? ""}`;
  return {
    gate: resolvePersonalGate({
      authStatus: input.authStatus,
      configured: input.configured,
      enabled,
    }),
    resourceKey,
    requestKey: `${resourceKey}:${input.revision}`,
  };
}

function useWrappedRequest({
  scope,
  period,
  clubId,
}: {
  readonly scope: WrappedScope;
  readonly period: WrappedPeriod;
  readonly clubId?: string | null;
}) {
  const auth = useAuth();
  const gateway = useRecapGateway();
  const { revision } = useClubInvalidation();
  const { gate, resourceKey, requestKey } = resolveWrappedGateAndKey({
    authStatus: auth.status,
    configured: auth.configured,
    userId: auth.user?.id,
    scope,
    period,
    clubId,
    revision,
  });
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getWrappedRecap({ scope, period, clubId: clubId ?? null }, signal);
      return res.ok ? { ok: true as const, data: res.recap } : res;
    },
    [gateway, scope, period, clubId],
  );
  return { authError: auth.error, gate, resourceKey, requestKey, fetchFn };
}

/** Loads Personal or Club Wrapped summary card for live authenticated or preview mode. */
export function useWrappedRecap(query: {
  readonly scope: WrappedScope;
  readonly period: WrappedPeriod;
  readonly clubId?: string | null;
}): AnalyticsLoadState<WrappedRecapCard> {
  const { scope, period, clubId } = query;
  const { state } = useAppState();
  const req = useWrappedRequest({ scope, period, clubId: clubId ?? null });
  const settled = useGatewayFetch({
    shouldFetch: req.gate === "fetch",
    resourceKey: req.resourceKey,
    requestKey: req.requestKey,
    fallbackError: "Network error loading Wrapped recap",
    fetchFn: req.fetchFn,
  });
  const preview = useMemo(
    () => buildPreviewWrapped(state, { scope, period, clubId: clubId ?? null }),
    [state, scope, period, clubId],
  );
  if (req.gate !== "preview") {
    return materializeLoadState({
      gate: req.gate,
      authError: req.authError,
      resourceKey: req.resourceKey,
      settled,
    });
  }
  return preview === null
    ? { mode: "error", message: "Club not found" }
    : { mode: "ready", data: preview };
}

/** Loads Challenge Recap card stats for a completed or in-progress Challenge. */
export function useChallengeRecap(
  challengeId: string | null,
): AnalyticsLoadState<ChallengeRecapCard> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useRecapGateway();
  const { challengeRevision } = useChallengeInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: challengeId !== null && challengeId.length > 0,
  });
  const resourceKey = `challenge-recap:${auth.user?.id ?? ""}:${challengeId ?? ""}`;
  const requestKey = `${resourceKey}:${challengeRevision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getChallengeRecap(challengeId ?? "", signal);
      return res.ok ? { ok: true as const, data: res.recap } : res;
    },
    [gateway, challengeId],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading Challenge recap",
    fetchFn,
  });
  const preview = useMemo(
    () => (challengeId === null ? null : buildPreviewChallengeRecap(state, challengeId)),
    [state, challengeId],
  );
  if (gate === "preview") {
    return preview === null
      ? { mode: "error", message: "Challenge not found" }
      : { mode: "ready", data: preview };
  }
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}
