import type { BrandId, CheckInStatus, Flavor, TimeWindow } from "@/types/domain";
import { isCounted } from "./eligibility";
import { isInWindow } from "./time";

export interface FlavorCount {
  readonly flavorId: string;
  readonly count: number;
}

export interface RankedFlavorCount extends FlavorCount {
  readonly rank: number;
}

export interface ClubFlavorCountWithChampion extends RankedFlavorCount {
  readonly championMemberId: string | null;
  readonly championCount: number;
}

export interface StatsCheckIn {
  readonly id: string;
  readonly memberId: string;
  readonly brand: BrandId;
  readonly flavorId: string | null;
  readonly consumedAt: string;
  readonly status: CheckInStatus;
}

const GLOBAL_WINDOW_FACTOR: Readonly<Record<TimeWindow, number>> = {
  all: 1,
  year: 0.418,
  month: 0.0613,
  week: 0.0149,
};

export interface GlobalCountsOptions {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly checkIns?: readonly StatsCheckIn[];
  readonly baselineIds?: ReadonlySet<string>;
  readonly nowIso?: string;
}

function isEligibleFlavorCountCheckIn(
  checkIn: StatsCheckIn,
  options: {
    readonly window: TimeWindow;
    readonly nowIso: string;
    readonly offBrand: boolean;
    readonly canonicalFlavorIds?: ReadonlySet<string>;
  },
): boolean {
  if (checkIn.status !== "verified" || checkIn.flavorId === null) return false;
  if (
    options.canonicalFlavorIds !== undefined &&
    !options.canonicalFlavorIds.has(checkIn.flavorId)
  ) {
    return false;
  }
  if ((checkIn.brand !== "monster") !== options.offBrand) return false;
  return isInWindow(checkIn.consumedAt, options.window, options.nowIso);
}

export function localFlavorCounts(
  checkIns: readonly StatsCheckIn[],
  options: {
    readonly window: TimeWindow;
    readonly nowIso: string;
    readonly offBrand: boolean;
    readonly canonicalFlavorIds?: ReadonlySet<string>;
  },
): readonly FlavorCount[] {
  const counts = new Map<string, number>();
  const seenCheckInIds = new Set<string>();
  for (const c of checkIns) {
    if (seenCheckInIds.has(c.id)) continue;
    seenCheckInIds.add(c.id);
    if (!isEligibleFlavorCountCheckIn(c, options) || c.flavorId === null) continue;
    counts.set(c.flavorId, (counts.get(c.flavorId) ?? 0) + 1);
  }
  return [...counts]
    .map(([flavorId, count]) => ({ flavorId, count }))
    .toSorted((a, b) => b.count - a.count || a.flavorId.localeCompare(b.flavorId));
}

/** Filters to canonical flavor IDs, sorts descending by count, and attaches 1-based ranks. */
export function rankFlavorCounts(
  rows: readonly FlavorCount[],
  canonicalFlavorIds: ReadonlySet<string>,
): readonly RankedFlavorCount[] {
  return rows
    .filter((r) => r.count > 0 && canonicalFlavorIds.has(r.flavorId))
    .toSorted((a, b) => b.count - a.count || a.flavorId.localeCompare(b.flavorId))
    .map((r, index) => ({ ...r, rank: index + 1 }));
}

function deltaForCheckIn(
  c: Pick<StatsCheckIn, "id" | "status">,
  baselineIds?: ReadonlySet<string>,
): number {
  const isBaseline = baselineIds?.has(c.id) ?? false;
  if (isBaseline) return c.status === "voided" ? -1 : 0;
  return c.status === "voided" ? 0 : 1;
}

export function globalDeltaByFlavor(
  checkIns: readonly StatsCheckIn[],
  options: {
    readonly window: TimeWindow;
    readonly nowIso?: string;
    readonly baselineIds?: ReadonlySet<string>;
  },
): ReadonlyMap<string, number> {
  const deltas = new Map<string, number>();
  for (const c of checkIns) {
    if (c.flavorId === null) continue;
    if (options.nowIso !== undefined && !isInWindow(c.consumedAt, options.window, options.nowIso)) {
      continue;
    }
    const delta = deltaForCheckIn(c, options.baselineIds);
    if (delta !== 0) deltas.set(c.flavorId, (deltas.get(c.flavorId) ?? 0) + delta);
  }
  return deltas;
}

export function globalFlavorCounts(
  catalog: readonly Flavor[],
  options: GlobalCountsOptions,
): readonly FlavorCount[] {
  const factor = GLOBAL_WINDOW_FACTOR[options.window];
  const deltas =
    options.checkIns === undefined
      ? new Map<string, number>()
      : globalDeltaByFlavor(options.checkIns, {
          window: options.window,
          ...(options.nowIso === undefined ? {} : { nowIso: options.nowIso }),
          ...(options.baselineIds === undefined ? {} : { baselineIds: options.baselineIds }),
        });
  return catalog
    .filter((f) => (f.brand !== "monster") === options.offBrand)
    .map((f) => ({
      flavorId: f.id,
      count: Math.max(0, Math.round(f.globalCount * factor) + (deltas.get(f.id) ?? 0)),
    }))
    .toSorted((a, b) => b.count - a.count || a.flavorId.localeCompare(b.flavorId));
}

export interface GlobalRankOptions {
  readonly window: TimeWindow;
  readonly checkIns?: readonly StatsCheckIn[];
  readonly baselineIds?: ReadonlySet<string>;
  readonly nowIso?: string;
}

export function globalRank(
  catalog: readonly Flavor[],
  flavorId: string,
  windowOrOptions: TimeWindow | GlobalRankOptions,
): { readonly rank: number; readonly count: number } | null {
  const target = catalog.find((f) => f.id === flavorId);
  if (target === undefined) return null;
  const opts = typeof windowOrOptions === "string" ? { window: windowOrOptions } : windowOrOptions;
  const ranked = globalFlavorCounts(catalog, { ...opts, offBrand: target.brand !== "monster" });
  const index = ranked.findIndex((r) => r.flavorId === flavorId);
  const entry = ranked[index];
  return entry === undefined ? null : { rank: index + 1, count: entry.count };
}

export interface MemberCount {
  readonly memberId: string;
  readonly count: number;
}

export function memberCounts(
  checkIns: readonly StatsCheckIn[],
  options: { readonly window: TimeWindow; readonly nowIso: string },
): readonly MemberCount[] {
  const counts = new Map<string, number>();
  for (const c of checkIns) {
    if (!isCounted(c) || !isInWindow(c.consumedAt, options.window, options.nowIso)) continue;
    counts.set(c.memberId, (counts.get(c.memberId) ?? 0) + 1);
  }
  return [...counts]
    .map(([memberId, count]) => ({ memberId, count }))
    .toSorted((a, b) => b.count - a.count || a.memberId.localeCompare(b.memberId));
}

interface MemberTally {
  readonly count: number;
  readonly earliestMs: number;
}

function recordFlavorTally(
  perFlavor: Map<string, { total: number; members: Map<string, MemberTally> }>,
  checkIn: StatsCheckIn,
): void {
  if (checkIn.flavorId === null) return;
  const bucket = perFlavor.get(checkIn.flavorId) ?? { total: 0, members: new Map() };
  bucket.total += 1;
  const prev = bucket.members.get(checkIn.memberId);
  const parsedMs = Date.parse(checkIn.consumedAt);
  const ts = Number.isFinite(parsedMs) ? parsedMs : Number.MAX_SAFE_INTEGER;
  const earliestMs = prev === undefined ? ts : Math.min(prev.earliestMs, ts);
  bucket.members.set(checkIn.memberId, { count: (prev?.count ?? 0) + 1, earliestMs });
  perFlavor.set(checkIn.flavorId, bucket);
}

function pickChampion(members: ReadonlyMap<string, MemberTally>): {
  readonly memberId: string | null;
  readonly count: number;
} {
  const winner = [...members.entries()].toSorted(
    ([idA, a], [idB, b]) =>
      b.count - a.count || a.earliestMs - b.earliestMs || idA.localeCompare(idB),
  )[0];
  return winner === undefined
    ? { memberId: null, count: 0 }
    : { memberId: winner[0], count: winner[1].count };
}

/** Aggregates Club flavor counts by window and attributes each Flavor Champion crown. */
export function clubFlavorCountsWithChampions(
  checkIns: readonly StatsCheckIn[],
  options: {
    readonly window: TimeWindow;
    readonly nowIso: string;
    readonly offBrand: boolean;
    readonly canonicalFlavorIds?: ReadonlySet<string>;
  },
): readonly ClubFlavorCountWithChampion[] {
  const perFlavor = new Map<string, { total: number; members: Map<string, MemberTally> }>();
  const seen = new Set<string>();
  for (const c of checkIns) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    if (isEligibleFlavorCountCheckIn(c, options)) recordFlavorTally(perFlavor, c);
  }
  return [...perFlavor.entries()]
    .map(([flavorId, bucket]) => {
      const champ = pickChampion(bucket.members);
      return {
        flavorId,
        count: bucket.total,
        championMemberId: champ.memberId,
        championCount: champ.count,
      };
    })
    .toSorted((a, b) => b.count - a.count || a.flavorId.localeCompare(b.flavorId))
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export function caffeineTotal(
  checkIns: readonly Pick<StatsCheckIn, "flavorId" | "status">[],
  catalog: readonly Flavor[],
): number {
  const byId = new Map(catalog.map((f) => [f.id, f]));
  return checkIns
    .filter(isCounted)
    .reduce(
      (sum, c) => sum + (c.flavorId === null ? 0 : (byId.get(c.flavorId)?.caffeineMg ?? 0)),
      0,
    );
}
