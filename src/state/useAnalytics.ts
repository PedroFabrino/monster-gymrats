"use client";

import { useCallback, useEffect, useState } from "react";
import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import type { TimeWindow } from "@/types/domain";
import { useAnalyticsGateway } from "./AnalyticsGatewayProvider";
import {
  materializeLoadState,
  resolveGlobalGate,
  resolvePersonalGate,
  type AnalyticsLoadState,
  type AnalyticsOutcome,
} from "./analytics-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";

interface SettledOutcome<T> {
  readonly key: string;
  readonly outcome: AnalyticsOutcome<T>;
}

function useGatewayFetch<T>(input: {
  readonly shouldFetch: boolean;
  readonly requestKey: string;
  readonly fallbackError: string;
  readonly fetchFn: (signal: AbortSignal) => Promise<AnalyticsOutcome<T>>;
}): SettledOutcome<T> | null {
  const { shouldFetch, requestKey, fallbackError, fetchFn } = input;
  const [settled, setSettled] = useState<SettledOutcome<T> | null>(null);

  useEffect(() => {
    if (!shouldFetch) return undefined;
    const controller = new AbortController();
    void fetchFn(controller.signal)
      .then((outcome) => {
        if (!controller.signal.aborted) setSettled({ key: requestKey, outcome });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : fallbackError;
          setSettled({ key: requestKey, outcome: { ok: false, message } });
        }
      });
    return () => controller.abort();
  }, [shouldFetch, requestKey, fallbackError, fetchFn]);

  return settled;
}

/** Loads personal analytics when authenticated, returning explicit preview/loading/ready/error states. */
export function usePersonalAnalytics(query: {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly month?: string;
  readonly enabled?: boolean;
}): AnalyticsLoadState<PersonalAnalyticsResponse> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useAnalyticsGateway();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: query.enabled !== false,
  });
  const tz = auth.profile?.timezone ?? "";
  const requestKey = `${query.window}:${String(query.offBrand)}:${query.month ?? ""}:${state.seq}:${state.checkIns.length}:${tz}`;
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
    requestKey,
    fallbackError: "Network error loading personal analytics",
    fetchFn,
  });

  return materializeLoadState({ gate, authError: auth.error, requestKey, settled });
}

/** Loads public global Flavor counts whenever Supabase is configured, or preview locally. */
export function useGlobalFlavorCounts(query: {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly enabled: boolean;
}): AnalyticsLoadState<GlobalFlavorCountsResponse> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useAnalyticsGateway();
  const gate = resolveGlobalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: query.enabled,
  });
  const requestKey = `${query.window}:${String(query.offBrand)}:${state.seq}:${state.checkIns.length}`;
  const fetchFn = useCallback(
    (signal: AbortSignal) =>
      gateway.getGlobalFlavorCounts({ window: query.window, offBrand: query.offBrand }, signal),
    [gateway, query.window, query.offBrand],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    requestKey,
    fallbackError: "Network error loading global Flavor counts",
    fetchFn,
  });

  return materializeLoadState({ gate, authError: auth.error, requestKey, settled });
}
