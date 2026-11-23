import { z } from "zod";
import { dexProgress, isCanonicalMonsterFlavor, personalDex } from "@/domain/dex";
import { clubFlavorCountsWithChampions, localFlavorCounts } from "@/domain/stats";
import { dayActivity, monsterStreak } from "@/domain/streak";
import { dayKey, isInWindow } from "@/domain/time";
import type { Club, Flavor, Member } from "@/types/domain";
import {
  collectNewDexUnlockNames,
  finalizeWrappedCard,
  type RecapCheckInRecord,
  type RecapCrownHighlight,
  type WrappedPeriod,
  type WrappedRecapCard,
} from "./recap-shared";

export {
  buildClubWrappedRecap,
  toFlavorHighlights,
  type RecapCheckInRecord,
  type RecapCrownHighlight,
  type RecapFlavorHighlight,
  type WrappedPeriod,
  type WrappedRecapCard,
  type WrappedScope,
} from "./recap-shared";

export const WrappedPeriodSchema = z.enum(["month", "year", "all"]);
export const WrappedScopeSchema = z.enum(["personal", "club"]);

export const WrappedRecapQuerySchema = z
  .object({
    scope: WrappedScopeSchema.default("personal"),
    period: WrappedPeriodSchema.default("month"),
    clubId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((query) => query.scope !== "club" || query.clubId !== undefined, {
    message: "clubId is required when scope is 'club'",
    path: ["clubId"],
  });

function collectMemberCrownsAcrossClubs(input: {
  readonly member: Member;
  readonly clubDetails: readonly {
    readonly club: Club;
    readonly checkIns: readonly RecapCheckInRecord[];
  }[];
  readonly flavors: readonly Flavor[];
  readonly canonicalMonsterIds: ReadonlySet<string>;
  readonly period: WrappedPeriod;
  readonly nowIso: string;
}): readonly RecapCrownHighlight[] {
  const flavorNameById = new Map(input.flavors.map((f) => [f.id, f.name]));
  const crowns: RecapCrownHighlight[] = [];
  for (const entry of input.clubDetails) {
    const counts = clubFlavorCountsWithChampions(entry.checkIns, {
      window: input.period,
      nowIso: input.nowIso,
      offBrand: false,
      canonicalFlavorIds: input.canonicalMonsterIds,
    });
    for (const row of counts) {
      if (row.championMemberId !== input.member.id) continue;
      crowns.push({
        flavorId: row.flavorId,
        flavorName: flavorNameById.get(row.flavorId) ?? row.flavorId,
        clubName: entry.club.name,
        holderName: input.member.displayName,
        count: row.championCount,
      });
    }
  }
  return crowns.toSorted((a, b) => b.count - a.count || a.flavorName.localeCompare(b.flavorName));
}

function preparePersonalInputs(input: {
  readonly member: Member;
  readonly period: WrappedPeriod;
  readonly nowIso: string;
  readonly checkIns: readonly RecapCheckInRecord[];
  readonly flavors: readonly Flavor[];
}) {
  const canonicalMonster = input.flavors.filter(isCanonicalMonsterFlavor);
  const monsterIds = new Set(canonicalMonster.map((f) => f.id));
  const active = input.checkIns.filter(
    (c) =>
      c.memberId === input.member.id &&
      c.status !== "voided" &&
      isInWindow(c.consumedAt, input.period, input.nowIso),
  );
  const topCounts = localFlavorCounts(active, {
    window: input.period,
    nowIso: input.nowIso,
    offBrand: false,
    canonicalFlavorIds: monsterIds,
  });
  const dexMap = personalDex(input.checkIns, input.member.id, monsterIds);
  const streak = monsterStreak(
    dayActivity(input.checkIns, input.member.id, input.member.timezone),
    dayKey(input.nowIso, input.member.timezone),
  );
  return { canonicalMonster, monsterIds, active, topCounts, dexMap, streak };
}

/** Aggregates Personal Monthly, Yearly, or All-Time Wrapped card stats for a Member. */
export function buildPersonalWrappedRecap(input: {
  readonly member: Member;
  readonly period: WrappedPeriod;
  readonly nowIso: string;
  readonly checkIns: readonly RecapCheckInRecord[];
  readonly clubDetails: readonly {
    readonly club: Club;
    readonly checkIns: readonly RecapCheckInRecord[];
  }[];
  readonly flavors: readonly Flavor[];
}): WrappedRecapCard {
  const data = preparePersonalInputs(input);
  const crowns = collectMemberCrownsAcrossClubs({
    ...input,
    canonicalMonsterIds: data.monsterIds,
  });
  return finalizeWrappedCard({
    scope: "personal",
    period: input.period,
    subjectId: input.member.id,
    subjectName: input.member.displayName,
    subtitle: `@${input.member.handle}`,
    active: data.active,
    flavors: input.flavors,
    topCounts: data.topCounts,
    dexProgress: dexProgress(data.dexMap, data.canonicalMonster),
    newUnlockNames: collectNewDexUnlockNames({ ...input, entries: data.dexMap }),
    streakCurrent: data.streak.current,
    streakLongest: data.streak.longest,
    streakLeaderName: data.streak.longest > 0 ? input.member.displayName : null,
    crowns,
  });
}
