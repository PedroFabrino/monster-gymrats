import { z } from "zod";
import type { Challenge, ChallengeScope, Club, Flavor, Member } from "@/types/domain";
import { dedupeEligibleCheckIns, type EligibilityCheckIn } from "./eligibility";
import { challengeStandings, todayCapNotice, type CapNotice } from "./scoring";
import { rankFlavorCounts, type RankedFlavorCount } from "./stats";
import { dayKey } from "./time";

export const ChallengeIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,64}$/, "Invalid Challenge ID");

const TargetClubIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,64}$/, "Invalid Club ID");

export const ChallengeScopeSchema = z.enum(["club", "community"]);
export const BrandRuleSchema = z.enum(["monster_only", "multi_brand"]);
export const ScoringModeSchema = z.enum([
  "total_cans",
  "flavor_dex",
  "active_days",
  "flavor_hunter",
]);
export const ClubVsClubModeSchema = z.enum(["total", "average"]);

function isValidTimestamp(raw: string): boolean {
  return Number.isFinite(Date.parse(raw));
}

const IsoTimestampSchema = z
  .string()
  .trim()
  .min(1, "Timestamp is required")
  .refine(isValidTimestamp, "Invalid ISO timestamp")
  .transform((value) => new Date(value).toISOString());

export const CreateChallengeInputSchema = z
  .object({
    name: z.string().trim().min(3, "Challenge name must be at least 3 characters").max(40),
    scope: ChallengeScopeSchema,
    clubId: TargetClubIdSchema.nullable().optional().default(null),
    brandRule: BrandRuleSchema.optional().default("monster_only"),
    scoring: ScoringModeSchema.optional().default("total_cans"),
    dailyPointCap: z.number().int().min(1).max(10).optional().default(1),
    startsAt: IsoTimestampSchema,
    endsAt: IsoTimestampSchema,
  })
  .refine((data) => data.scope !== "club" || data.clubId !== null, {
    message: "Target Club is required for a Club Challenge",
    path: ["clubId"],
  })
  .refine((data) => data.scope !== "community" || data.clubId === null, {
    message: "Community Challenge cannot belong to a single Club",
    path: ["clubId"],
  })
  .refine((data) => Date.parse(data.endsAt) > Date.parse(data.startsAt), {
    message: "End date must be after start date",
    path: ["endsAt"],
  });

export type CreateChallengeInput = z.infer<typeof CreateChallengeInputSchema>;

export const EnrollChallengeInputSchema = z.object({
  clubId: TargetClubIdSchema.nullable().optional().default(null),
  enrolled: z.boolean().optional().default(true),
});

export type EnrollChallengeInput = z.infer<typeof EnrollChallengeInputSchema>;

export interface ChallengeRecord {
  readonly id: string;
  readonly name: string;
  readonly scope: ChallengeScope;
  readonly clubId: string | null;
  readonly brandRule: z.infer<typeof BrandRuleSchema>;
  readonly scoring: z.infer<typeof ScoringModeSchema>;
  readonly dailyPointCap: number;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly createdBy: string;
}

export interface ChallengeIndividualStanding {
  readonly memberId: string;
  readonly displayName: string;
  readonly handle: string;
  readonly avatarColor: string;
  readonly avatarUrl: string | null;
  readonly points: number;
  readonly cans: number;
  readonly cappedOut: number;
  readonly unlockedFlavors: number;
  readonly rank: number;
  readonly isPreviewRival?: boolean | undefined;
}

export interface ChallengeClubStanding {
  readonly clubId: string;
  readonly name: string;
  readonly memberCount: number;
  readonly totalPoints: number;
  readonly totalCans: number;
  readonly averagePoints: number;
  readonly rank: number;
}

export interface ChallengeDetailView {
  readonly challenge: Challenge;
  readonly enrolledClubIds: readonly string[];
  readonly individualStandings: readonly ChallengeIndividualStanding[];
  readonly clubTotalStandings: readonly ChallengeClubStanding[];
  readonly clubAverageStandings: readonly ChallengeClubStanding[];
  readonly flavorCounts: readonly RankedFlavorCount[];
  readonly unlockedFlavorIds: readonly string[];
  readonly viewerCapNotice: CapNotice;
}

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Builds a URL-safe deterministic Challenge slug from name, scope, and token. */
export function buildChallengeSlug(name: string, scope: ChallengeScope, token = "ch1"): string {
  const prefix = scope === "community" ? "g" : "c";
  const stem = slugifyName(name).slice(0, 42) || (scope === "community" ? "community" : "club");
  return `${prefix}-${stem}-${token}`.slice(0, 64);
}

/** Converts a persisted ChallengeRecord and enrollment metadata into a Challenge summary. */
export function buildChallengeSummary(input: {
  readonly record: ChallengeRecord;
  readonly playerCount: number;
  readonly joined: boolean;
}): Challenge {
  const { record } = input;
  return {
    id: record.id,
    name: record.name,
    scope: record.scope,
    clubId: record.clubId,
    brandRule: record.brandRule,
    scoring: record.scoring,
    dailyPointCap: record.dailyPointCap,
    startsAt: record.startsAt,
    endsAt: record.endsAt,
    playerCount: input.playerCount,
    joined: input.joined,
  };
}

function unlockedCountByMember(
  checkIns: readonly EligibilityCheckIn[],
): ReadonlyMap<string, number> {
  const perMember = new Map<string, Set<string>>();
  for (const c of checkIns) {
    const keys = perMember.get(c.memberId) ?? new Set<string>();
    keys.add(c.flavorId ?? c.id);
    perMember.set(c.memberId, keys);
  }
  return new Map([...perMember].map(([id, keys]) => [id, keys.size]));
}

function buildIndividualStandings(input: {
  readonly challenge: Challenge;
  readonly eligible: readonly EligibilityCheckIn[];
  readonly participants: readonly Member[];
}): readonly ChallengeIndividualStanding[] {
  const byId = new Map(input.participants.map((m) => [m.id, m]));
  const unlockedByMember = unlockedCountByMember(input.eligible);
  return challengeStandings(input.challenge, input.eligible, input.participants).map(
    (score, index) => {
      const member = byId.get(score.memberId);
      return {
        memberId: score.memberId,
        displayName: member?.displayName ?? "Member",
        handle: member?.handle ?? "member",
        avatarColor: member?.avatarColor ?? "#95D600",
        avatarUrl: member?.avatarUrl ?? null,
        points: score.points,
        cans: score.cans,
        cappedOut: score.cappedOut,
        unlockedFlavors: unlockedByMember.get(score.memberId) ?? 0,
        rank: index + 1,
      };
    },
  );
}

function computeClubStandingsBase(input: {
  readonly challenge: Challenge;
  readonly eligible: readonly EligibilityCheckIn[];
  readonly enrolledClubs: readonly Club[];
  readonly memberById: ReadonlyMap<string, Member>;
}): readonly Omit<ChallengeClubStanding, "rank">[] {
  return input.enrolledClubs.map((club) => {
    const participants = club.memberIds.map((id) => ({
      id,
      timezone: input.memberById.get(id)?.timezone,
    }));
    const scores = challengeStandings(input.challenge, input.eligible, participants);
    const totalPoints = scores.reduce((sum, s) => sum + s.points, 0);
    const totalCans = scores.reduce((sum, s) => sum + s.cans, 0);
    const memberCount = club.memberIds.length;
    return {
      clubId: club.id,
      name: club.name,
      memberCount,
      totalPoints,
      totalCans,
      averagePoints: Math.round((totalPoints / Math.max(1, memberCount)) * 10) / 10,
    };
  });
}

function buildChallengeFlavorCounts(
  eligible: readonly EligibilityCheckIn[],
  flavors: readonly Flavor[],
): readonly RankedFlavorCount[] {
  const canonicalIds = new Set(
    flavors.filter((f) => f.catalogStatus === "canonical").map((f) => f.id),
  );
  const counts = new Map<string, number>();
  for (const c of eligible) {
    if (c.status !== "verified" || c.flavorId === null) continue;
    counts.set(c.flavorId, (counts.get(c.flavorId) ?? 0) + 1);
  }
  return rankFlavorCounts(
    [...counts].map(([flavorId, count]) => ({ flavorId, count })),
    canonicalIds,
  );
}

function rankClubStandings(clubBase: readonly Omit<ChallengeClubStanding, "rank">[]): {
  readonly clubTotalStandings: readonly ChallengeClubStanding[];
  readonly clubAverageStandings: readonly ChallengeClubStanding[];
} {
  return {
    clubTotalStandings: clubBase
      .toSorted((a, b) => b.totalPoints - a.totalPoints || a.clubId.localeCompare(b.clubId))
      .map((entry, idx) => ({ ...entry, rank: idx + 1 })),
    clubAverageStandings: clubBase
      .toSorted(
        (a, b) =>
          b.averagePoints - a.averagePoints ||
          b.totalPoints - a.totalPoints ||
          a.clubId.localeCompare(b.clubId),
      )
      .map((entry, idx) => ({ ...entry, rank: idx + 1 })),
  };
}

function prepareDetailProjectionInputs(input: {
  readonly challenge: Challenge;
  readonly participantMembers: readonly Member[];
  readonly enrolledClubs: readonly Club[];
  readonly checkIns: readonly EligibilityCheckIn[];
  readonly viewerMemberId: string;
  readonly viewerTimezone?: string | undefined;
}) {
  const competitorSet = new Set([
    ...input.participantMembers.map((m) => m.id),
    ...input.enrolledClubs.flatMap((c) => c.memberIds),
  ]);
  const eligible = dedupeEligibleCheckIns(input.checkIns, input.challenge).filter((c) =>
    competitorSet.has(c.memberId),
  );
  const memberById = new Map(input.participantMembers.map((m) => [m.id, m]));
  const viewerTz = input.viewerTimezone ?? memberById.get(input.viewerMemberId)?.timezone ?? "UTC";
  return { eligible, memberById, viewerTz };
}

/** Assembles deterministic Individual and Club Total/Average Challenge standings plus Flavor Dex data. */
export function assembleChallengeDetailProjection(input: {
  readonly challenge: Challenge;
  readonly participantMembers: readonly Member[];
  readonly enrolledClubs: readonly Club[];
  readonly checkIns: readonly EligibilityCheckIn[];
  readonly flavors: readonly Flavor[];
  readonly viewerMemberId: string;
  readonly viewerTimezone?: string | undefined;
  readonly nowIso: string;
}): ChallengeDetailView {
  const { eligible, memberById, viewerTz } = prepareDetailProjectionInputs(input);
  const clubBase = computeClubStandingsBase({
    challenge: input.challenge,
    eligible,
    enrolledClubs: input.enrolledClubs,
    memberById,
  });
  const flavorCounts = buildChallengeFlavorCounts(eligible, input.flavors);
  return {
    challenge: input.challenge,
    enrolledClubIds: input.enrolledClubs.map((c) => c.id),
    individualStandings: buildIndividualStandings({
      challenge: input.challenge,
      eligible,
      participants: input.participantMembers,
    }),
    ...rankClubStandings(clubBase),
    flavorCounts,
    unlockedFlavorIds: flavorCounts.map((f) => f.flavorId).toSorted(),
    viewerCapNotice: todayCapNotice(input.challenge, eligible, {
      memberId: input.viewerMemberId,
      todayKey: dayKey(input.nowIso, viewerTz),
      timeZone: viewerTz,
    }),
  };
}
