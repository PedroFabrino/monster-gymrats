"use client";

import { useCallback } from "react";
import type { ClubDetailView, ClubInvitePreview } from "@/domain/club";
import type { Club, TimeWindow } from "@/types/domain";
import {
  materializeLoadState,
  resolveGlobalGate,
  resolvePersonalGate,
  type AnalyticsLoadState,
} from "./analytics-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import { useClubGateway, useClubInvalidation } from "./ClubGatewayProvider";
import { previewClubDetail, previewInviteFromState } from "./clubs-state";
import { myClubs } from "./selectors";
import { useGatewayFetch } from "./useGatewayFetch";

/** Loads the signed-in Member's joined permanent Clubs, or seeded preview Clubs. */
export function useClubsList(): AnalyticsLoadState<readonly Club[]> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const { revision } = useClubInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: true,
  });
  const resourceKey = `clubs:${auth.user?.id ?? ""}`;
  const requestKey = `${resourceKey}:${revision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.listMyClubs(signal);
      return res.ok ? { ok: true as const, data: res.clubs } : res;
    },
    [gateway],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading Clubs",
    fetchFn,
  });
  if (gate === "preview") return { mode: "ready", data: myClubs(state) };
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}

/** Loads Club standings, flavor counts, Flavor Champion crowns, and cooperative Dex. */
export function useClubDetail(
  clubId: string | null,
  window: TimeWindow,
): AnalyticsLoadState<ClubDetailView> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const { revision } = useClubInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: clubId !== null && clubId.length > 0,
  });
  const resourceKey = `club:${auth.user?.id ?? ""}:${clubId ?? ""}:${window}`;
  const requestKey = `${resourceKey}:${revision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getClubDetail(clubId ?? "", window, signal);
      return res.ok ? { ok: true as const, data: res.detail } : res;
    },
    [gateway, clubId, window],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading Club details",
    fetchFn,
  });

  if (gate === "preview") {
    const localClub = state.clubs.find((c) => c.id === clubId);
    if (localClub === undefined) return { mode: "error", message: "Club was not found" };
    return { mode: "ready", data: previewClubDetail(state, localClub, window) };
  }
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}

/** Loads a privacy-safe Club invite card for /join/<code> in live or preview mode. */
export function useClubInvitePreview(code: string): AnalyticsLoadState<ClubInvitePreview> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const gate = resolveGlobalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: code.trim().length > 0,
  });
  const resourceKey = `invite:${code.trim().toLowerCase()}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getInvitePreview(code, signal);
      return res.ok ? { ok: true as const, data: res.preview } : res;
    },
    [gateway, code],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey: resourceKey,
    fallbackError: "Network error loading Club invite",
    fetchFn,
  });

  if (gate === "preview") {
    const preview = previewInviteFromState(state, code);
    return preview === null
      ? { mode: "error", message: "Club invite was not found" }
      : { mode: "ready", data: preview };
  }
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}
