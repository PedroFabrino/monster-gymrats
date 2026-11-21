import type { Challenge, RivalEntry, ScoringMode } from "@/types/domain";
import {
  dedupeEligibleCheckIns,
  type EligibilityChallenge,
  type EligibilityCheckIn,
} from "./eligibility";
import { dayKey } from "./time";

export interface MemberScore {
  readonly memberId: string;
  readonly points: number;
  readonly cans: number;
  readonly cappedOut: number;
}

export type ScoringChallenge = EligibilityChallenge & Pick<Challenge, "scoring" | "dailyPointCap">;

export type ScoringTarget =
  string | { readonly memberId: string; readonly timeZone?: string | undefined };

export type StandingsParticipant =
  string | { readonly id: string; readonly timezone?: string | undefined };

export const SCORING_LABEL: Readonly<Record<ScoringMode, string>> = {
  total_cans: "Total Cans",
  flavor_dex: "Flavor Dex Mode",
  active_days: "Active Days",
  flavor_hunter: "Flavor Hunter Points",
};

export const SCORING_HINT: Readonly<Record<ScoringMode, string>> = {
  total_cans: "1 point per can, up to the Daily Point Cap",
  flavor_dex: "1 point per unique Flavor logged",
  active_days: "1 point per day with a Check-In",
  flavor_hunter: "1 point per capped can, +2 for every new Flavor (uncapped)",
};

const NEW_FLAVOR_BONUS = 2;

function sortedEligibleForMember(
  checkIns: readonly EligibilityCheckIn[],
  challenge: EligibilityChallenge,
  memberId: string,
): readonly EligibilityCheckIn[] {
  return dedupeEligibleCheckIns(checkIns, challenge, memberId).toSorted(
    (a, b) =>
      Date.parse(a.consumedAt) - Date.parse(b.consumedAt) ||
      a.consumedAt.localeCompare(b.consumedAt) ||
      a.id.localeCompare(b.id),
  );
}

function pointsFor(
  sorted: readonly EligibilityCheckIn[],
  options: { readonly mode: ScoringMode; readonly cap: number; readonly timeZone: string },
): number {
  const { mode, cap, timeZone } = options;
  if (mode === "flavor_dex") return new Set(sorted.map((c) => c.flavorId ?? c.id)).size;
  if (mode === "active_days")
    return new Set(sorted.map((c) => dayKey(c.consumedAt, timeZone))).size;
  const perDay = new Map<string, number>();
  const seen = new Set<string>();
  let points = 0;
  for (const c of sorted) {
    const day = dayKey(c.consumedAt, timeZone);
    const used = perDay.get(day) ?? 0;
    perDay.set(day, used + 1);
    const basePoint = used < cap ? 1 : 0;
    const flavorKey = c.flavorId ?? c.id;
    const bonus = mode === "flavor_hunter" && !seen.has(flavorKey) ? NEW_FLAVOR_BONUS : 0;
    seen.add(flavorKey);
    points += basePoint + bonus;
  }
  return points;
}

function cappedOutCount(
  sorted: readonly EligibilityCheckIn[],
  cap: number,
  timeZone: string,
): number {
  const perDay = new Map<string, number>();
  for (const c of sorted) {
    const key = dayKey(c.consumedAt, timeZone);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  return [...perDay.values()].reduce((sum, n) => sum + Math.max(0, n - cap), 0);
}

export function scoreMember(
  challenge: ScoringChallenge,
  checkIns: readonly EligibilityCheckIn[],
  memberOrTarget: ScoringTarget,
): MemberScore {
  const memberId = typeof memberOrTarget === "string" ? memberOrTarget : memberOrTarget.memberId;
  const timeZone = typeof memberOrTarget === "string" ? "UTC" : (memberOrTarget.timeZone ?? "UTC");
  const sorted = sortedEligibleForMember(checkIns, challenge, memberId);
  return {
    memberId,
    points: pointsFor(sorted, {
      mode: challenge.scoring,
      cap: challenge.dailyPointCap,
      timeZone,
    }),
    cans: sorted.length,
    cappedOut: cappedOutCount(sorted, challenge.dailyPointCap, timeZone),
  };
}

export function challengeStandings(
  challenge: ScoringChallenge,
  checkIns: readonly EligibilityCheckIn[],
  participants: readonly StandingsParticipant[],
): readonly MemberScore[] {
  return participants
    .map((participant) =>
      typeof participant === "string"
        ? scoreMember(challenge, checkIns, participant)
        : scoreMember(challenge, checkIns, {
            memberId: participant.id,
            timeZone: participant.timezone,
          }),
    )
    .toSorted(
      (a, b) => b.points - a.points || b.cans - a.cans || a.memberId.localeCompare(b.memberId),
    );
}

export interface CapNotice {
  readonly cansToday: number;
  readonly pointsToday: number;
}

export function todayCapNotice(
  challenge: Pick<ScoringChallenge, "brandRule" | "startsAt" | "endsAt" | "dailyPointCap">,
  checkIns: readonly EligibilityCheckIn[],
  options: {
    readonly memberId: string;
    readonly todayKey: string;
    readonly timeZone?: string | undefined;
  },
): CapNotice {
  const timeZone = options.timeZone ?? "UTC";
  const today = dedupeEligibleCheckIns(checkIns, challenge, options.memberId).filter(
    (c) => dayKey(c.consumedAt, timeZone) === options.todayKey,
  );
  return {
    cansToday: today.length,
    pointsToday: Math.min(today.length, challenge.dailyPointCap),
  };
}

export type ClubVsClubMode = "total" | "average";

export interface ClubStanding {
  readonly id: string;
  readonly name: string;
  readonly members: number;
  readonly score: number;
}

export function clubVsClub(
  entries: readonly RivalEntry[],
  mode: ClubVsClubMode,
): readonly ClubStanding[] {
  return entries
    .map((e) => ({
      id: e.id,
      name: e.name,
      members: e.members,
      score:
        mode === "total" ? e.points : Math.round((e.points / Math.max(1, e.members)) * 10) / 10,
    }))
    .toSorted((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
