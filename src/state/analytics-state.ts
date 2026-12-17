import type { Club } from "@/types/domain";
import { HOME_CLUB_ID } from "@/data/mock-data";
import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import type { PersonalDexEntry } from "@/domain/dex";
import {
  isPreviewFallbackAllowed,
  SERVICE_NOT_CONFIGURED_MESSAGE,
} from "@/domain/preview-fallback";
import type { AuthStatus } from "./AuthProvider";
import type { DexCellView } from "./dex-selectors";

export type AnalyticsLoadState<T> =
  | { readonly mode: "preview" }
  | { readonly mode: "unauthenticated" }
  | { readonly mode: "loading" }
  | { readonly mode: "ready"; readonly data: T }
  | { readonly mode: "error"; readonly message: string };

export type AnalyticsOutcome<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

type PersonalGate =
  "preview" | "fetch" | "unauthenticated" | "loading" | "auth_error" | "unavailable";
type GlobalGate = "preview" | "fetch" | "loading" | "disabled" | "unavailable";

export { SERVICE_NOT_CONFIGURED_MESSAGE };

/** Unconfigured clients preview seeded data outside production and fail closed in production. */
function resolveUnconfiguredGate(): "preview" | "unavailable" {
  return isPreviewFallbackAllowed(process.env.NODE_ENV) ? "preview" : "unavailable";
}

export function resolvePersonalGate(input: {
  readonly authStatus: AuthStatus;
  readonly configured: boolean;
  readonly enabled: boolean;
}): PersonalGate {
  if (input.authStatus === "loading") return "loading";
  if (!input.configured) return resolveUnconfiguredGate();
  if (input.authStatus === "error") return "auth_error";
  if (input.authStatus !== "authenticated") return "unauthenticated";
  return input.enabled ? "fetch" : "unauthenticated";
}

export function resolveGlobalGate(input: {
  readonly authStatus: AuthStatus;
  readonly configured: boolean;
  readonly enabled: boolean;
}): GlobalGate {
  if (input.authStatus === "loading") return "loading";
  if (!input.configured) return resolveUnconfiguredGate();
  return input.enabled ? "fetch" : "disabled";
}

function mapSettledOutcome<T>(
  resourceKey: string,
  settled: { readonly key: string; readonly outcome: AnalyticsOutcome<T> } | null,
): AnalyticsLoadState<T> {
  if (settled === null || settled.key !== resourceKey) return { mode: "loading" };
  return settled.outcome.ok
    ? { mode: "ready", data: settled.outcome.data }
    : { mode: "error", message: settled.outcome.message };
}

export function materializeLoadState<T>(input: {
  readonly gate: PersonalGate | GlobalGate;
  readonly authError: string | null;
  readonly resourceKey: string;
  readonly settled: { readonly key: string; readonly outcome: AnalyticsOutcome<T> } | null;
}): AnalyticsLoadState<T> {
  if (input.gate === "preview") return { mode: "preview" };
  if (input.gate === "loading") return { mode: "loading" };
  if (input.gate === "unavailable")
    return { mode: "error", message: SERVICE_NOT_CONFIGURED_MESSAGE };
  if (input.gate === "auth_error") {
    return { mode: "error", message: input.authError ?? "Unable to verify session" };
  }
  if (input.gate === "unauthenticated" || input.gate === "disabled") {
    return { mode: "unauthenticated" };
  }
  return mapSettledOutcome(input.resourceKey, input.settled);
}

export function pickPersonalDexEntry(input: {
  readonly loadState: AnalyticsLoadState<PersonalAnalyticsResponse>;
  readonly flavorId: string;
  readonly localEntry: PersonalDexEntry | undefined;
}): PersonalDexEntry | undefined {
  if (input.loadState.mode === "preview") return input.localEntry;
  if (input.loadState.mode !== "ready") return undefined;
  const item = input.loadState.data.dexItems.find((i) => i.flavorId === input.flavorId);
  if (item === undefined) return undefined;
  return {
    count: item.count,
    avgRating: item.avgRating,
    ratedCount: item.ratedCount,
    firstAt: item.firstAt,
  };
}

export function resolveDetailClub(input: {
  readonly configured: boolean;
  readonly clubId: string | null;
  readonly clubs: readonly Club[];
}): Club | undefined {
  const previewAllowed = isPreviewFallbackAllowed(process.env.NODE_ENV);
  const effectiveClubId =
    input.configured || !previewAllowed ? input.clubId : (input.clubId ?? HOME_CLUB_ID);
  if (effectiveClubId === null) return undefined;
  return input.clubs.find((c) => c.id === effectiveClubId);
}

export function resolveDexCells(input: {
  readonly loadState: AnalyticsLoadState<PersonalAnalyticsResponse>;
  readonly previewCells: ReadonlyMap<string, DexCellView>;
}): ReadonlyMap<string, DexCellView> {
  if (input.loadState.mode === "preview") return input.previewCells;
  if (input.loadState.mode !== "ready") return new Map();
  return new Map(
    input.loadState.data.dexItems.map((item) => [
      item.flavorId,
      {
        count: item.count,
        crowned: false,
        avgRating: item.avgRating,
        firstAt: item.firstAt,
      },
    ]),
  );
}

export function pickGlobalFlavorEntry(input: {
  readonly loadState: AnalyticsLoadState<GlobalFlavorCountsResponse>;
  readonly flavorId: string;
}): { readonly count: number; readonly rankLabel: string } | null {
  if (input.loadState.mode !== "ready") return null;
  const item = input.loadState.data.items.find((i) => i.flavorId === input.flavorId);
  return {
    count: item?.count ?? 0,
    rankLabel: item === undefined ? "—" : `#${item.rank}`,
  };
}
