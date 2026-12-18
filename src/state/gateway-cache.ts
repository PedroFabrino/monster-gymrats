import type { AnalyticsOutcome } from "./analytics-state";

export interface SettledGatewayOutcome<T> {
  readonly key: string;
  readonly outcome: AnalyticsOutcome<T>;
}

/** Any keyed result whose outcome discriminates success with `ok`. */
export interface SettledLike {
  readonly key: string;
  readonly outcome: { readonly ok: boolean };
}

export interface GatewayCache {
  get<S extends SettledLike>(resourceKey: string): S | null;
  set<S extends SettledLike>(resourceKey: string, settled: S): void;
  clear(): void;
}

function isSettledLike(value: unknown): value is SettledLike {
  if (typeof value !== "object" || value === null) return false;
  return "key" in value && "outcome" in value;
}

/**
 * A failed background revalidation must not replace data that was already shown for the same
 * resource; any other transition adopts the next outcome.
 */
export function mergeSettled<S extends SettledLike>(prev: S | null, next: S): S {
  if (next.outcome.ok) return next;
  if (prev !== null && prev.key === next.key && prev.outcome.ok) return prev;
  return next;
}

/** Stores only successful outcomes so revisits never flash an old error. */
export function cacheIfOk<S extends SettledLike>(
  cache: GatewayCache | null,
  resourceKey: string,
  settled: S,
): void {
  if (settled.outcome.ok) cache?.set(resourceKey, settled);
}

export interface BackgroundErrorDecision {
  readonly report: boolean;
  readonly lastErrorKey: string | null;
}

/**
 * Decides whether a failed background revalidation (prior data was kept) should be reported:
 * once per resource until the next success; first-load errors are shown by the consumer instead.
 */
export function shouldReportBackgroundError(input: {
  readonly key: string;
  readonly ok: boolean;
  readonly keptPrior: boolean;
  readonly lastErrorKey: string | null;
}): BackgroundErrorDecision {
  if (input.ok) return { report: false, lastErrorKey: null };
  if (!input.keptPrior) return { report: false, lastErrorKey: input.lastErrorKey };
  if (input.lastErrorKey === input.key) return { report: false, lastErrorKey: input.key };
  return { report: true, lastErrorKey: input.key };
}

/**
 * In-memory last-settled store keyed by resource identity. Entries are written only by
 * `useGatewayFetch` and the timeline hook for the same key and payload type, so narrowing the
 * stored `unknown` back to the caller's settled type is sound after the shape guard.
 */
export function createGatewayCache(): GatewayCache {
  const entries = new Map<string, unknown>();
  return {
    get<S extends SettledLike>(resourceKey: string): S | null {
      const entry = entries.get(resourceKey);
      return isSettledLike(entry) ? (entry as S) : null;
    },
    set<S extends SettledLike>(resourceKey: string, settled: S): void {
      entries.set(resourceKey, settled);
    },
    clear(): void {
      entries.clear();
    },
  };
}
