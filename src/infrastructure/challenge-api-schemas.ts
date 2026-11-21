import { z } from "zod";
import { BrandRuleSchema, ChallengeScopeSchema, ScoringModeSchema } from "@/domain/challenge";

export const ChallengePayloadSchema = z.object({
  id: z.string(),
  name: z.string(),
  scope: ChallengeScopeSchema,
  clubId: z.string().nullable(),
  brandRule: BrandRuleSchema,
  scoring: ScoringModeSchema,
  dailyPointCap: z.number().int().min(1),
  startsAt: z.string(),
  endsAt: z.string(),
  playerCount: z.number().int().min(0),
  joined: z.boolean(),
});

const IndividualStandingSchema = z.object({
  memberId: z.string(),
  displayName: z.string(),
  handle: z.string(),
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  points: z.number().int().min(0),
  cans: z.number().int().min(0),
  cappedOut: z.number().int().min(0),
  unlockedFlavors: z.number().int().min(0),
  rank: z.number().int().min(1),
  isPreviewRival: z.boolean().optional(),
});

const ClubStandingSchema = z.object({
  clubId: z.string(),
  name: z.string(),
  memberCount: z.number().int().min(0),
  totalPoints: z.number().int().min(0),
  totalCans: z.number().int().min(0),
  averagePoints: z.number().min(0),
  rank: z.number().int().min(1),
});

const RankedFlavorCountSchema = z.object({
  flavorId: z.string(),
  count: z.number().int().min(1),
  rank: z.number().int().min(1),
});

export const ChallengeListSuccessSchema = z.object({
  challenges: z.array(ChallengePayloadSchema),
});

export const ChallengeMutationSuccessSchema = z.object({
  challenge: ChallengePayloadSchema,
});

export const ChallengeDetailSuccessSchema = z.object({
  challenge: ChallengePayloadSchema,
  enrolledClubIds: z.array(z.string()),
  individualStandings: z.array(IndividualStandingSchema),
  clubTotalStandings: z.array(ClubStandingSchema),
  clubAverageStandings: z.array(ClubStandingSchema),
  flavorCounts: z.array(RankedFlavorCountSchema),
  unlockedFlavorIds: z.array(z.string()),
  viewerCapNotice: z.object({
    cansToday: z.number().int().min(0),
    pointsToday: z.number().int().min(0),
  }),
});
