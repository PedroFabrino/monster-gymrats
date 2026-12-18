"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalyticsOutcome } from "./analytics-state";
import { cacheIfOk, mergeSettled, type SettledGatewayOutcome } from "./gateway-cache";
import { useBackgroundErrorReport } from "./useBackgroundErrorReport";
import { useGatewayCache } from "./GatewayCacheProvider";

export type { SettledGatewayOutcome } from "./gateway-cache";

/**
 * AbortController-guarded stale-while-revalidate fetch. `resourceKey` identifies the data shown;
 * `requestKey` (resourceKey plus invalidation counters) only triggers refetches.
 */
export function useGatewayFetch<T>(input: {
  readonly shouldFetch: boolean;
  readonly resourceKey: string;
  readonly requestKey: string;
  readonly fallbackError: string;
  readonly fetchFn: (signal: AbortSignal) => Promise<AnalyticsOutcome<T>>;
  readonly onBackgroundError?: ((message: string) => void) | undefined;
}): SettledGatewayOutcome<T> | null {
  const { shouldFetch, resourceKey, requestKey, fallbackError, fetchFn, onBackgroundError } = input;
  const cache = useGatewayCache();
  const [settled, setSettled] = useState<SettledGatewayOutcome<T> | null>(null);
  const latest = useRef<SettledGatewayOutcome<T> | null>(null);
  const report = useBackgroundErrorReport(onBackgroundError);

  useEffect(() => {
    if (!shouldFetch) return undefined;
    const controller = new AbortController();
    const settle = (outcome: AnalyticsOutcome<T>) => {
      if (controller.signal.aborted) return;
      const local = latest.current?.key === resourceKey ? latest.current : null;
      const prev = local ?? cache?.get<SettledGatewayOutcome<T>>(resourceKey) ?? null;
      const next = { key: resourceKey, outcome };
      const merged = mergeSettled(prev, next);
      report(resourceKey, outcome, merged !== next);
      latest.current = merged;
      cacheIfOk(cache, resourceKey, merged);
      setSettled(merged);
    };
    void fetchFn(controller.signal)
      .then(settle)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        settle({ ok: false, message: error instanceof Error ? error.message : fallbackError });
      });
    return () => controller.abort();
  }, [shouldFetch, resourceKey, requestKey, fallbackError, fetchFn, cache, report]);

  if (settled !== null && settled.key === resourceKey) return settled;
  return cache?.get<SettledGatewayOutcome<T>>(resourceKey) ?? null;
}
