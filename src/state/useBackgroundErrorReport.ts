"use client";

import { useCallback, useRef } from "react";
import { shouldReportBackgroundError } from "./gateway-cache";

type ReportableOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Returns a stable function that reports a failed background revalidation at most once per
 * resource until the next success. `keptPrior` is true when prior data stayed on screen.
 */
export function useBackgroundErrorReport(onError: ((message: string) => void) | undefined) {
  const lastErrorKey = useRef<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  return useCallback((key: string, outcome: ReportableOutcome, keptPrior: boolean) => {
    const decision = shouldReportBackgroundError({
      key,
      ok: outcome.ok,
      keptPrior,
      lastErrorKey: lastErrorKey.current,
    });
    lastErrorKey.current = decision.lastErrorKey;
    if (decision.report && !outcome.ok) onErrorRef.current?.(outcome.message);
  }, []);
}
