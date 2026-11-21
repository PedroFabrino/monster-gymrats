import type { BrandId, CheckInStatus, Flavor, FlavorSeries } from "@/types/domain";

export interface DexCheckIn {
  readonly memberId: string;
  readonly brand: BrandId;
  readonly flavorId: string | null;
  readonly rating: number | null;
  readonly consumedAt: string;
  readonly status: CheckInStatus;
}

export interface PersonalDexEntry {
  readonly count: number;
  readonly avgRating: number | null;
  readonly ratedCount: number;
  readonly firstAt: string;
}

export interface ClubDexEntry {
  readonly count: number;
  readonly firstDiscovererId: string;
  readonly firstAt: string;
  readonly championId: string;
  readonly championCount: number;
}

export interface DexProgress {
  readonly unlocked: number;
  readonly total: number;
  readonly pct: number;
}

export type MonsterFlavorSeries = Exclude<FlavorSeries, "Off-Brand">;

export interface SeriesDexProgress {
  readonly series: MonsterFlavorSeries;
  readonly unlocked: number;
  readonly total: number;
  readonly pct: number;
}

export const MONSTER_SERIES = [
  "Ultra",
  "Original",
  "Juice",
  "Rehab",
  "Java",
  "Reserve",
  "Nitro",
] as const;

/** Returns true for official canonical Monster Energy catalog Flavors. */
export function isCanonicalMonsterFlavor(flavor: Pick<Flavor, "brand" | "catalogStatus">): boolean {
  return flavor.brand === "monster" && flavor.catalogStatus === "canonical";
}

function isCanonicalMonsterDexCheckIn(
  checkIn: DexCheckIn,
  canonicalMonsterIds?: ReadonlySet<string>,
): boolean {
  if (checkIn.status !== "verified" || checkIn.brand !== "monster" || checkIn.flavorId === null) {
    return false;
  }
  return canonicalMonsterIds === undefined || canonicalMonsterIds.has(checkIn.flavorId);
}

function dexCheckIns(
  checkIns: readonly DexCheckIn[],
  canonicalMonsterIds?: ReadonlySet<string>,
): readonly DexCheckIn[] {
  return checkIns
    .filter((c) => isCanonicalMonsterDexCheckIn(c, canonicalMonsterIds))
    .toSorted(
      (a, b) =>
        Date.parse(a.consumedAt) - Date.parse(b.consumedAt) || a.memberId.localeCompare(b.memberId),
    );
}

interface DexAccumulator {
  readonly count: number;
  readonly ratingSum: number;
  readonly ratedCount: number;
  readonly firstAt: string;
}

function accumulatePersonalCheckIn(
  prev: DexAccumulator | undefined,
  checkIn: DexCheckIn,
): DexAccumulator {
  const base = prev ?? { count: 0, ratingSum: 0, ratedCount: 0, firstAt: checkIn.consumedAt };
  const rated = checkIn.rating !== null;
  return {
    count: base.count + 1,
    ratingSum: base.ratingSum + (checkIn.rating ?? 0),
    ratedCount: base.ratedCount + (rated ? 1 : 0),
    firstAt: base.firstAt,
  };
}

export function personalDex(
  checkIns: readonly DexCheckIn[],
  memberId: string,
  canonicalMonsterIds?: ReadonlySet<string>,
): ReadonlyMap<string, PersonalDexEntry> {
  const sums = new Map<string, DexAccumulator>();
  for (const c of dexCheckIns(
    checkIns.filter((x) => x.memberId === memberId),
    canonicalMonsterIds,
  )) {
    const key = c.flavorId;
    if (key !== null) sums.set(key, accumulatePersonalCheckIn(sums.get(key), c));
  }
  return new Map(
    [...sums].map(([id, s]) => [
      id,
      {
        count: s.count,
        avgRating: s.ratedCount === 0 ? null : s.ratingSum / s.ratedCount,
        ratedCount: s.ratedCount,
        firstAt: s.firstAt,
      },
    ]),
  );
}

function topMember(perMember: ReadonlyMap<string, number>): [string, number] {
  return [...perMember].reduce<[string, number]>(
    (best, entry) => (entry[1] > best[1] ? entry : best),
    ["", 0],
  );
}

export function clubDex(
  checkIns: readonly DexCheckIn[],
  canonicalMonsterIds?: ReadonlySet<string>,
): ReadonlyMap<string, ClubDexEntry> {
  const firsts = new Map<string, { memberId: string; at: string }>();
  const perFlavor = new Map<string, Map<string, number>>();
  for (const c of dexCheckIns(checkIns, canonicalMonsterIds)) {
    const key = c.flavorId ?? "";
    if (!firsts.has(key)) firsts.set(key, { memberId: c.memberId, at: c.consumedAt });
    const members = perFlavor.get(key) ?? new Map<string, number>();
    members.set(c.memberId, (members.get(c.memberId) ?? 0) + 1);
    perFlavor.set(key, members);
  }
  return new Map(
    [...perFlavor].map(([id, members]) => {
      const first = firsts.get(id) ?? { memberId: "", at: "" };
      const [championId, championCount] = topMember(members);
      const count = [...members.values()].reduce((sum, n) => sum + n, 0);
      return [
        id,
        { count, firstDiscovererId: first.memberId, firstAt: first.at, championId, championCount },
      ];
    }),
  );
}

export function dexProgress(
  unlockedIds: ReadonlySet<string> | ReadonlyMap<string, unknown>,
  catalog: readonly Flavor[],
): DexProgress {
  const total = catalog.length;
  const unlocked = catalog.filter((f) => unlockedIds.has(f.id)).length;
  return { unlocked, total, pct: total === 0 ? 0 : Math.round((unlocked / total) * 100) };
}

/** Computes unlocked vs. total Monster Flavors for each canonical Flavor Series. */
export function groupDexBySeries(
  catalog: readonly Flavor[],
  unlockedIds: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): readonly SeriesDexProgress[] {
  const canonicalMonster = catalog.filter(isCanonicalMonsterFlavor);
  return MONSTER_SERIES.map((series) => {
    const inSeries = canonicalMonster.filter((f) => f.series === series);
    const progress = dexProgress(unlockedIds, inSeries);
    return { series, ...progress };
  });
}

export function championCrowns(
  dex: ReadonlyMap<string, ClubDexEntry>,
  memberId: string,
): readonly string[] {
  return [...dex].filter(([, e]) => e.championId === memberId).map(([id]) => id);
}
