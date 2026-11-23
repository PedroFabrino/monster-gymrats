import { z } from "zod";
import { WrappedPeriodSchema, WrappedScopeSchema } from "@/domain/recap";
import { ChallengePayloadSchema } from "./challenge-api-schemas";

const RecapFlavorHighlightSchema = z.object({
  flavorId: z.string(),
  name: z.string(),
  color: z.string(),
  accent: z.string(),
  count: z.number().int().min(0),
});

const RecapCrownHighlightSchema = z.object({
  flavorId: z.string(),
  flavorName: z.string(),
  clubName: z.string(),
  holderName: z.string(),
  count: z.number().int().min(0),
});

export const WrappedRecapCardSchema = z.object({
  scope: WrappedScopeSchema,
  period: WrappedPeriodSchema,
  periodLabel: z.string(),
  subjectId: z.string(),
  subjectName: z.string(),
  subtitle: z.string(),
  totalCans: z.number().int().min(0),
  monsterCans: z.number().int().min(0),
  offBrandCans: z.number().int().min(0),
  caffeineMg: z.number().int().min(0),
  topFlavors: z.array(RecapFlavorHighlightSchema),
  dexProgress: z.object({
    unlocked: z.number().int().min(0),
    total: z.number().int().min(0),
    pct: z.number().min(0).max(100),
  }),
  newDexUnlocksCount: z.number().int().min(0),
  newDexUnlockNames: z.array(z.string()),
  streakCurrent: z.number().int().min(0),
  streakLongest: z.number().int().min(0),
  streakLeaderName: z.string().nullable(),
  crownsCount: z.number().int().min(0),
  crowns: z.array(RecapCrownHighlightSchema),
  shareText: z.string(),
});

const ChallengeRecapStandingSchema = z.object({
  memberId: z.string(),
  displayName: z.string(),
  handle: z.string(),
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  points: z.number().int().min(0),
  cans: z.number().int().min(0),
  unlockedFlavors: z.number().int().min(0),
  rank: z.number().int().min(1),
});

const ChallengeClubWinnerSchema = z.object({
  clubId: z.string(),
  name: z.string(),
  totalPoints: z.number().int().min(0),
  averagePoints: z.number().min(0),
  memberCount: z.number().int().min(0),
});

const ChallengeFlavorChampionSchema = z.object({
  flavorId: z.string(),
  flavorName: z.string(),
  memberId: z.string(),
  displayName: z.string(),
  count: z.number().int().min(0),
});

export const ChallengeRecapCardSchema = z.object({
  challenge: ChallengePayloadSchema,
  clubName: z.string().nullable(),
  completed: z.boolean(),
  totalCans: z.number().int().min(0),
  participantCount: z.number().int().min(0),
  winner: ChallengeRecapStandingSchema.nullable(),
  topClubWinner: ChallengeClubWinnerSchema.nullable(),
  podium: z.array(ChallengeRecapStandingSchema),
  viewerStanding: ChallengeRecapStandingSchema.nullable(),
  topFlavors: z.array(RecapFlavorHighlightSchema),
  newDexUnlocksCount: z.number().int().min(0),
  newDexUnlockNames: z.array(z.string()),
  bestStreakDays: z.number().int().min(0),
  bestStreakHolderName: z.string().nullable(),
  flavorChampions: z.array(ChallengeFlavorChampionSchema),
  shareText: z.string(),
});

export const WrappedRecapSuccessSchema = z.object({
  recap: WrappedRecapCardSchema,
});

export const ChallengeRecapSuccessSchema = z.object({
  recap: ChallengeRecapCardSchema,
});
