import { clubDex, dexProgress, isCanonicalMonsterFlavor, type DexProgress } from "@/domain/dex";
import {
  caffeineTotal,
  clubFlavorCountsWithChampions,
  localFlavorCounts,
  type FlavorCount,
} from "@/domain/stats";
import { dayActivity, monsterStreak } from "@/domain/streak";
import { dayKey, isInWindow, TIME_WINDOW_LABEL } from "@/domain/time";
import type { Club, Flavor, Member, StoredCheckIn } from "@/types/domain";

export type WrappedPeriod = "month" | "year" | "all";
export type WrappedScope = "personal" | "club";

export interface RecapFlavorHighlight {
  readonly flavorId: string;
  readonly name: string;
  readonly color: string;
  readonly accent: string;
  readonly count: number;
}

export interface RecapCrownHighlight {
  readonly flavorId: string;
  readonly flavorName: string;
  readonly clubName: string;
  readonly holderName: string;
  readonly count: number;
}

export interface WrappedRecapCard {
  readonly scope: WrappedScope;
  readonly period: WrappedPeriod;
  readonly periodLabel: string;
  readonly subjectId: string;
  readonly subjectName: string;
  readonly subtitle: string;
  readonly totalCans: number;
  readonly monsterCans: number;
  readonly offBrandCans: number;
  readonly caffeineMg: number;
  readonly topFlavors: readonly RecapFlavorHighlight[];
  readonly dexProgress: DexProgress;
  readonly newDexUnlocksCount: number;
  readonly newDexUnlockNames: readonly string[];
  readonly streakCurrent: number;
  readonly streakLongest: number;
  readonly streakLeaderName: string | null;
  readonly crownsCount: number;
  readonly crowns: readonly RecapCrownHighlight[];
  readonly shareText: string;
}

export interface RecapCheckInRecord {
  readonly id: string;
  readonly memberId: string;
  readonly brand: StoredCheckIn["brand"];
  readonly flavorId: string | null;
  readonly rating: number | null;
  readonly consumedAt: string;
  readonly status: StoredCheckIn["status"];
}

/** Maps FlavorCount rows onto display metadata from canonical Flavors. */
export function toFlavorHighlights(
  counts: readonly FlavorCount[],
  flavors: readonly Flavor[],
  limit = 3,
): readonly RecapFlavorHighlight[] {
  const byId = new Map(flavors.map((f) => [f.id, f]));
  return counts.slice(0, limit).map((item) => {
    const flavor = byId.get(item.flavorId);
    return {
      flavorId: item.flavorId,
      name: flavor?.name ?? item.flavorId,
      color: flavor?.color ?? "#95D600",
      accent: flavor?.accent ?? "#95D600",
      count: item.count,
    };
  });
}

/** Collects flavor names first unlocked within the selected time window. */
export function collectNewDexUnlockNames(input: {
  readonly entries: ReadonlyMap<string, { readonly firstAt: string }>;
  readonly flavors: readonly Flavor[];
  readonly period: WrappedPeriod;
  readonly nowIso: string;
}): readonly string[] {
  const nameById = new Map(input.flavors.map((f) => [f.id, f.name]));
  const unlocked: { readonly firstAt: string; readonly name: string }[] = [];
  for (const [flavorId, entry] of input.entries) {
    if (!isInWindow(entry.firstAt, input.period, input.nowIso)) continue;
    unlocked.push({ firstAt: entry.firstAt, name: nameById.get(flavorId) ?? flavorId });
  }
  return unlocked
    .toSorted(
      (a, b) => Date.parse(b.firstAt) - Date.parse(a.firstAt) || a.name.localeCompare(b.name),
    )
    .map((entry) => entry.name);
}

/** Formats Wrapped share text for both Personal and Club recap cards. */
export function buildWrappedShareText(input: {
  readonly subjectName: string;
  readonly periodLabel: string;
  readonly totalCans: number;
  readonly dexPct: number;
  readonly streakLongest: number;
  readonly crownsCount: number;
}): string {
  return [
    `${input.subjectName} — Monster Rats ${input.periodLabel} Wrapped:`,
    `${input.totalCans} cans`,
    `${input.dexPct}% Flavor Dex`,
    `${input.streakLongest}d best streak`,
    `${input.crownsCount} Flavor Champion crown${input.crownsCount === 1 ? "" : "s"}`,
  ].join(" • ");
}

interface FinalizeWrappedCardInput {
  readonly scope: WrappedScope;
  readonly period: WrappedPeriod;
  readonly subjectId: string;
  readonly subjectName: string;
  readonly subtitle: string;
  readonly active: readonly RecapCheckInRecord[];
  readonly flavors: readonly Flavor[];
  readonly topCounts: readonly FlavorCount[];
  readonly dexProgress: DexProgress;
  readonly newUnlockNames: readonly string[];
  readonly streakCurrent: number;
  readonly streakLongest: number;
  readonly streakLeaderName: string | null;
  readonly crowns: readonly RecapCrownHighlight[];
}

/** Assembles a WrappedRecapCard from normalized windowed stats and streak/crown slices. */
export function finalizeWrappedCard(input: FinalizeWrappedCardInput): WrappedRecapCard {
  const periodLabel = TIME_WINDOW_LABEL[input.period];
  const monsterCans = input.active.filter((c) => c.brand === "monster").length;
  const totalCans = input.active.length;
  const shareText = buildWrappedShareText({
    subjectName: input.subjectName,
    periodLabel,
    totalCans,
    dexPct: input.dexProgress.pct,
    streakLongest: input.streakLongest,
    crownsCount: input.crowns.length,
  });
  return {
    scope: input.scope,
    period: input.period,
    periodLabel,
    subjectId: input.subjectId,
    subjectName: input.subjectName,
    subtitle: input.subtitle,
    totalCans,
    monsterCans,
    offBrandCans: totalCans - monsterCans,
    caffeineMg: caffeineTotal(input.active, input.flavors),
    topFlavors: toFlavorHighlights(input.topCounts, input.flavors, 3),
    dexProgress: input.dexProgress,
    newDexUnlocksCount: input.newUnlockNames.length,
    newDexUnlockNames: input.newUnlockNames,
    streakCurrent: input.streakCurrent,
    streakLongest: input.streakLongest,
    streakLeaderName: input.streakLeaderName,
    crownsCount: input.crowns.length,
    crowns: input.crowns,
    shareText,
  };
}

function findBestClubStreak(input: {
  readonly members: readonly Member[];
  readonly checkIns: readonly RecapCheckInRecord[];
  readonly nowIso: string;
}): { readonly current: number; readonly longest: number; readonly leaderName: string | null } {
  let bestCurrent = 0;
  let bestLongest = 0;
  let leaderName: string | null = null;
  for (const member of input.members) {
    const streak = monsterStreak(
      dayActivity(input.checkIns, member.id, member.timezone),
      dayKey(input.nowIso, member.timezone),
    );
    if (streak.current > bestCurrent) bestCurrent = streak.current;
    if (streak.longest > bestLongest) {
      bestLongest = streak.longest;
      leaderName = member.displayName;
    }
  }
  return { current: bestCurrent, longest: bestLongest, leaderName };
}

function buildClubCrownHighlights(input: {
  readonly club: Club;
  readonly members: readonly Member[];
  readonly checkIns: readonly RecapCheckInRecord[];
  readonly flavors: readonly Flavor[];
  readonly canonicalMonsterIds: ReadonlySet<string>;
  readonly period: WrappedPeriod;
  readonly nowIso: string;
}): readonly RecapCrownHighlight[] {
  const memberById = new Map(input.members.map((m) => [m.id, m.displayName]));
  const flavorById = new Map(input.flavors.map((f) => [f.id, f.name]));
  return clubFlavorCountsWithChampions(input.checkIns, {
    window: input.period,
    nowIso: input.nowIso,
    offBrand: false,
    canonicalFlavorIds: input.canonicalMonsterIds,
  })
    .filter((row) => row.championMemberId !== null)
    .map((row) => ({
      flavorId: row.flavorId,
      flavorName: flavorById.get(row.flavorId) ?? row.flavorId,
      clubName: input.club.name,
      holderName: memberById.get(row.championMemberId ?? "") ?? "Member",
      count: row.championCount,
    }))
    .toSorted((a, b) => b.count - a.count || a.flavorName.localeCompare(b.flavorName));
}

/** Aggregates Monthly, Yearly, or All-Time Club Wrapped summary stats across all members. */
export function buildClubWrappedRecap(input: {
  readonly club: Club;
  readonly members: readonly Member[];
  readonly period: WrappedPeriod;
  readonly nowIso: string;
  readonly checkIns: readonly RecapCheckInRecord[];
  readonly flavors: readonly Flavor[];
}): WrappedRecapCard {
  const canonicalMonster = input.flavors.filter(isCanonicalMonsterFlavor);
  const monsterIds = new Set(canonicalMonster.map((f) => f.id));
  const active = input.checkIns.filter(
    (c) => c.status !== "voided" && isInWindow(c.consumedAt, input.period, input.nowIso),
  );
  const topCounts = localFlavorCounts(active, {
    window: input.period,
    nowIso: input.nowIso,
    offBrand: false,
    canonicalFlavorIds: monsterIds,
  });
  const dexMap = clubDex(input.checkIns, monsterIds);
  const streak = findBestClubStreak(input);
  return finalizeWrappedCard({
    scope: "club",
    period: input.period,
    subjectId: input.club.id,
    subjectName: input.club.name,
    subtitle: `${input.club.memberIds.length} members`,
    active,
    flavors: input.flavors,
    topCounts,
    dexProgress: dexProgress(dexMap, canonicalMonster),
    newUnlockNames: collectNewDexUnlockNames({ ...input, entries: dexMap }),
    streakCurrent: streak.current,
    streakLongest: streak.longest,
    streakLeaderName: streak.leaderName,
    crowns: buildClubCrownHighlights({ ...input, canonicalMonsterIds: monsterIds }),
  });
}
