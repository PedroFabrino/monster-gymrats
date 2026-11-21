"use client";

import { useEffect, useState } from "react";
import type { AnalyticsOutcome } from "./analytics-state";

export interface SettledGatewayOutcome<T> {
  readonly key: string;
  readonly outcome: AnalyticsOutcome<T>;
}

/** Shared AbortController-guarded fetch lifecycle with requestKey staleness clearing. */
export function useGatewayFetch<T>(input: {
  readonly shouldFetch: boolean;
  readonly requestKey: string;
  readonly fallbackError: string;
  readonly fetchFn: (signal: AbortSignal) => Promise<AnalyticsOutcome<T>>;
}): SettledGatewayOutcome<T> | null {
  const { shouldFetch, requestKey, fallbackError, fetchFn } = input;
  const [settled, setSettled] = useState<SettledGatewayOutcome<T> | null>(null);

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
