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
