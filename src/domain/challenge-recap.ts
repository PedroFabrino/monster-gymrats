import type { ChallengeDetailView } from "@/domain/challenge";
import { isCanonicalMonsterFlavor } from "@/domain/dex";
import { dedupeEligibleCheckIns, type EligibilityCheckIn } from "@/domain/eligibility";
import { toFlavorHighlights, type RecapFlavorHighlight } from "@/domain/recap";
import { clubFlavorCountsWithChampions } from "@/domain/stats";
import { dayActivity, monsterStreak } from "@/domain/streak";
import { dayKey } from "@/domain/time";
import type { Challenge, Flavor, Member } from "@/types/domain";

export interface ChallengeRecapStanding {
  readonly memberId: string;
  readonly displayName: string;
  readonly handle: string;
  readonly avatarColor: string;
  readonly avatarUrl: string | null;
  readonly points: number;
  readonly cans: number;
  readonly unlockedFlavors: number;
  readonly rank: number;
}

export interface ChallengeClubWinner {
  readonly clubId: string;
  readonly name: string;
  readonly totalPoints: number;
  readonly averagePoints: number;
  readonly memberCount: number;
}

export interface ChallengeFlavorChampion {
  readonly flavorId: string;
  readonly flavorName: string;
  readonly memberId: string;
  readonly displayName: string;
  readonly count: number;
}

export interface ChallengeRecapCard {
  readonly challenge: Challenge;
  readonly clubName: string | null;
  readonly completed: boolean;
  readonly totalCans: number;
  readonly participantCount: number;
  readonly winner: ChallengeRecapStanding | null;
  readonly topClubWinner: ChallengeClubWinner | null;
  readonly podium: readonly ChallengeRecapStanding[];
  readonly viewerStanding: ChallengeRecapStanding | null;
  readonly topFlavors: readonly RecapFlavorHighlight[];
  readonly newDexUnlocksCount: number;
  readonly newDexUnlockNames: readonly string[];
  readonly bestStreakDays: number;
  readonly bestStreakHolderName: string | null;
  readonly flavorChampions: readonly ChallengeFlavorChampion[];
  readonly shareText: string;
}

function toStandingRow(
  row: ChallengeDetailView["individualStandings"][number],
): ChallengeRecapStanding {
  return {
    memberId: row.memberId,
    displayName: row.displayName,
    handle: row.handle,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl,
    points: row.points,
    cans: row.cans,
    unlockedFlavors: row.unlockedFlavors,
    rank: row.rank,
  };
}

function toTopClubWinner(detail: ChallengeDetailView): ChallengeClubWinner | null {
  const top = detail.clubTotalStandings[0];
  if (top === undefined || top.totalPoints <= 0) return null;
  return {
    clubId: top.clubId,
    name: top.name,
    totalPoints: top.totalPoints,
    averagePoints: top.averagePoints,
    memberCount: top.memberCount,
  };
}

function computeChallengeBestStreak(input: {
  readonly eligible: readonly EligibilityCheckIn[];
  readonly participants: readonly Member[];
  readonly challenge: Challenge;
}): { readonly days: number; readonly holderName: string | null } {
  let best = 0;
  let holderName: string | null = null;
  for (const member of input.participants) {
    const longest = monsterStreak(
      dayActivity(input.eligible, member.id, member.timezone),
      dayKey(input.challenge.endsAt, member.timezone),
    ).longest;
    if (longest > best) {
      best = longest;
      holderName = member.displayName;
    }
  }
  return { days: best, holderName };
}

function collectChallengeUnlockNames(input: {
  readonly detail: ChallengeDetailView;
  readonly flavors: readonly Flavor[];
  readonly priorUnlockedIds?: ReadonlySet<string>;
}): readonly string[] {
  const byId = new Map(input.flavors.filter(isCanonicalMonsterFlavor).map((f) => [f.id, f.name]));
  const names: string[] = [];
  for (const flavorId of input.detail.unlockedFlavorIds) {
    if (input.priorUnlockedIds?.has(flavorId)) continue;
    const name = byId.get(flavorId);
    if (name !== undefined) names.push(name);
  }
  return names;
}

function computeChallengeFlavorChampions(input: {
  readonly eligible: readonly EligibilityCheckIn[];
  readonly participants: readonly Member[];
  readonly flavors: readonly Flavor[];
  readonly endsAt: string;
}): readonly ChallengeFlavorChampion[] {
  const memberById = new Map(input.participants.map((m) => [m.id, m.displayName]));
  const canonicalIds = new Set(
    input.flavors.filter((f) => f.catalogStatus === "canonical").map((f) => f.id),
  );
  const flavorNameById = new Map(input.flavors.map((f) => [f.id, f.name]));
  return clubFlavorCountsWithChampions(input.eligible, {
    window: "all",
    nowIso: input.endsAt,
    offBrand: false,
    canonicalFlavorIds: canonicalIds,
  })
    .filter((row) => row.championMemberId !== null)
    .map((row) => ({
      flavorId: row.flavorId,
      flavorName: flavorNameById.get(row.flavorId) ?? row.flavorId,
      memberId: row.championMemberId ?? "",
      displayName: memberById.get(row.championMemberId ?? "") ?? "Member",
      count: row.championCount,
    }))
    .toSorted((a, b) => b.count - a.count || a.flavorName.localeCompare(b.flavorName));
}

function buildChallengeShareText(input: {
  readonly challengeName: string;
  readonly winner: ChallengeRecapStanding | null;
  readonly totalCans: number;
  readonly newDexUnlocksCount: number;
  readonly bestStreakDays: number;
}): string {
  const lead =
    input.winner === null
      ? "No cans logged"
      : `Winner: ${input.winner.displayName} (${input.winner.points} pts)`;
  return `${input.challengeName} Recap — ${lead} • ${input.totalCans} cans • ${input.newDexUnlocksCount} Flavors unlocked • ${input.bestStreakDays}d best streak.`;
}

function prepareChallengeMetrics(input: {
  readonly detail: ChallengeDetailView;
  readonly checkIns: readonly EligibilityCheckIn[];
  readonly participants: readonly Member[];
  readonly flavors: readonly Flavor[];
  readonly priorUnlockedIds?: ReadonlySet<string>;
}) {
  const competitorIds = new Set(input.participants.map((m) => m.id));
  const eligible = dedupeEligibleCheckIns(input.checkIns, input.detail.challenge).filter((c) =>
    competitorIds.has(c.memberId),
  );
  const standings = input.detail.individualStandings.map(toStandingRow);
  const newUnlockNames = collectChallengeUnlockNames({
    detail: input.detail,
    flavors: input.flavors,
    ...(input.priorUnlockedIds === undefined ? {} : { priorUnlockedIds: input.priorUnlockedIds }),
  });
  const streak = computeChallengeBestStreak({
    eligible,
    ...input,
    challenge: input.detail.challenge,
  });
  const champions = computeChallengeFlavorChampions({
    eligible,
    participants: input.participants,
    flavors: input.flavors,
    endsAt: input.detail.challenge.endsAt,
  });
  return { eligible, standings, newUnlockNames, streak, champions };
}

/** Builds a shareable Challenge Recap card summarizing winner, podium, unlocks, streak, and crowns. */
export function buildChallengeRecap(input: {
  readonly detail: ChallengeDetailView;
  readonly checkIns: readonly EligibilityCheckIn[];
  readonly participants: readonly Member[];
  readonly flavors: readonly Flavor[];
  readonly clubName: string | null;
  readonly viewerMemberId: string;
  readonly nowIso: string;
  readonly priorUnlockedIds?: ReadonlySet<string>;
}): ChallengeRecapCard {
  const m = prepareChallengeMetrics(input);
  const topCandidate = m.standings[0];
  const winner = topCandidate !== undefined && topCandidate.points > 0 ? topCandidate : null;
  return {
    challenge: input.detail.challenge,
    clubName: input.clubName,
    completed: Date.parse(input.nowIso) >= Date.parse(input.detail.challenge.endsAt),
    totalCans: m.eligible.length,
    participantCount: input.participants.length,
    winner,
    topClubWinner: toTopClubWinner(input.detail),
    podium: m.standings.slice(0, 3),
    viewerStanding: m.standings.find((row) => row.memberId === input.viewerMemberId) ?? null,
    topFlavors: toFlavorHighlights(input.detail.flavorCounts, input.flavors, 3),
    newDexUnlocksCount: m.newUnlockNames.length,
    newDexUnlockNames: m.newUnlockNames,
    bestStreakDays: m.streak.days,
    bestStreakHolderName: m.streak.holderName,
    flavorChampions: m.champions.slice(0, 5),
    shareText: buildChallengeShareText({
      challengeName: input.detail.challenge.name,
      winner,
      totalCans: m.eligible.length,
      newDexUnlocksCount: m.newUnlockNames.length,
      bestStreakDays: m.streak.days,
    }),
  };
}
