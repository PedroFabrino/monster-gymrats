"use client";

import { useCallback } from "react";
import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import type { TimeWindow } from "@/types/domain";
import { useAnalyticsGateway } from "./AnalyticsGatewayProvider";
import {
  materializeLoadState,
  resolveGlobalGate,
  resolvePersonalGate,
  type AnalyticsLoadState,
} from "./analytics-state";
import { useAuth } from "./AuthProvider";
import { useClubInvalidation } from "./ClubGatewayProvider";
import { useGatewayFetch } from "./useGatewayFetch";

/** Loads personal analytics when authenticated, returning explicit preview/loading/ready/error states. */
export function usePersonalAnalytics(query: {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly month?: string;
  readonly enabled?: boolean;
}): AnalyticsLoadState<PersonalAnalyticsResponse> {
  const auth = useAuth();
  const gateway = useAnalyticsGateway();
  const { revision } = useClubInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: query.enabled !== false,
  });
  const tz = auth.profile?.timezone ?? "";
  const resourceKey = `personal:${auth.user?.id ?? ""}:${query.window}:${String(query.offBrand)}:${query.month ?? ""}:${tz}`;
  const requestKey = `${resourceKey}:${revision}`;
  const fetchFn = useCallback(
    (signal: AbortSignal) =>
      gateway.getPersonalAnalytics(
        {
          window: query.window,
          offBrand: query.offBrand,
          ...(query.month === undefined ? {} : { month: query.month }),
        },
        signal,
      ),
    [gateway, query.window, query.offBrand, query.month],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading personal analytics",
    fetchFn,
  });

  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}

/** Loads public global Flavor counts whenever Supabase is configured, or preview locally. */
export function useGlobalFlavorCounts(query: {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly enabled: boolean;
}): AnalyticsLoadState<GlobalFlavorCountsResponse> {
  const auth = useAuth();
  const gateway = useAnalyticsGateway();
  const { revision } = useClubInvalidation();
  const gate = resolveGlobalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: query.enabled,
  });
  const resourceKey = `global:${query.window}:${String(query.offBrand)}`;
  const requestKey = `${resourceKey}:${revision}`;
  const fetchFn = useCallback(
    (signal: AbortSignal) =>
      gateway.getGlobalFlavorCounts({ window: query.window, offBrand: query.offBrand }, signal),
    [gateway, query.window, query.offBrand],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading global Flavor counts",
    fetchFn,
  });

  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}
