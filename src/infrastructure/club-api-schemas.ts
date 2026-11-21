import { z } from "zod";
import { TimeWindowSchema } from "@/domain/analytics";
import { MONSTER_SERIES } from "@/domain/dex";
import { StoredCheckInResponseSchema } from "./checkin-api-schemas";

export const ClubPayloadSchema = z.object({
  id: z.string(),
  name: z.string(),
  inviteCode: z.string(),
  memberIds: z.array(z.string()),
  adminIds: z.array(z.string()),
  tagline: z.string(),
  photoMandatory: z.boolean().optional().default(true),
});

export const MemberPayloadSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  handle: z.string(),
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  signatureFlavorId: z.string(),
});

const ClubMemberRankingSchema = z.object({
  memberId: z.string(),
  count: z.number().int().min(0),
  rank: z.number().int().min(1),
  crowns: z.number().int().min(0),
  crownedFlavorIds: z.array(z.string()),
});

const ClubFlavorCountItemSchema = z.object({
  flavorId: z.string(),
  count: z.number().int().min(0),
  rank: z.number().int().min(1),
  championMemberId: z.string().nullable(),
  championCount: z.number().int().min(0),
});

const ClubDexItemSchema = z.object({
  flavorId: z.string(),
  count: z.number().int().min(1),
  firstDiscovererId: z.string(),
  firstAt: z.string(),
  championId: z.string(),
  championCount: z.number().int().min(1),
});

const SeriesProgressSchema = z.object({
  series: z.enum(MONSTER_SERIES),
  unlocked: z.number().int().min(0),
  total: z.number().int().min(0),
  pct: z.number().int().min(0).max(100),
});

export const ClubListSuccessSchema = z.object({
  clubs: z.array(ClubPayloadSchema),
});

export const ClubMutationSuccessSchema = z.object({
  club: ClubPayloadSchema,
});

export const ClubInvitePreviewSuccessSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  inviteCode: z.string(),
  photoMandatory: z.boolean(),
  memberCount: z.number().int().min(0),
  unlockedFlavorsCount: z.number().int().min(0),
  totalMonsterFlavors: z.number().int().min(0),
  owner: z
    .object({
      id: z.string(),
      displayName: z.string(),
      handle: z.string(),
      avatarColor: z.string(),
      avatarUrl: z.string().nullable(),
    })
    .nullable(),
});

export const ClubDetailSuccessSchema = z.object({
  club: ClubPayloadSchema,
  members: z.array(MemberPayloadSchema),
  window: TimeWindowSchema,
  leaderboard: z.array(ClubMemberRankingSchema),
  flavorCounts: z.array(ClubFlavorCountItemSchema),
  offBrandFlavorCounts: z.array(ClubFlavorCountItemSchema),
  dexProgress: z.object({
    unlocked: z.number().int().min(0),
    total: z.number().int().min(0),
    pct: z.number().int().min(0).max(100),
  }),
  seriesProgress: z.array(SeriesProgressSchema),
  dexItems: z.array(ClubDexItemSchema),
  checkIns: z.array(StoredCheckInResponseSchema),
});
