import { z } from "zod";
import { TimeWindowSchema } from "@/domain/analytics";
import {
  clubDex,
  dexProgress,
  groupDexBySeries,
  isCanonicalMonsterFlavor,
  type DexCheckIn,
  type DexProgress,
  type SeriesDexProgress,
} from "@/domain/dex";
import { clubFlavorCountsWithChampions, memberCounts } from "@/domain/stats";
import type { Club, Flavor, Member, StoredCheckIn, TimeWindow } from "@/types/domain";

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function idToken(rawId: string): string {
  const clean = rawId.toLowerCase().replace(/[^a-z0-9]/g, "");
  return (clean.slice(-6) || "club1").padStart(2, "0");
}

export function buildClubSlug(name: string, token = "club1"): string {
  return `${slugify(name).slice(0, 48) || "club"}-${token}`;
}

export function buildClubInviteCode(name: string, suffix = "club1"): string {
  const stem = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 10);
  return `${stem || "CLUB"}-${suffix.toUpperCase()}`;
}

export function newClubId(name: string, seq: number): string {
  return `${slugify(name) || "club"}-${seq}`;
}

export function newInviteCode(name: string, seq: number): string {
  return `${slugify(name).replace(/-/g, "").slice(0, 6).toUpperCase() || "CLUB"}-${100 + seq}`;
}

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

export function buildClubInvitePath(inviteCode: string): string {
  return `/join/${encodeURIComponent(inviteCode.trim().toLowerCase())}`;
}

export function isPhotoMandatory(club: Pick<Club, "photoMandatory">): boolean {
  return club.photoMandatory ?? true;
}

export const CreateClubInputSchema = z.object({
  name: z.string().trim().min(3, "Club name must be at least 3 characters").max(40),
  tagline: z.string().trim().max(120).optional().default("Fresh Club. First can sets the tone."),
  photoMandatory: z.boolean().optional().default(true),
});

export const UpdateClubSettingsInputSchema = z.object({
  name: z.string().trim().min(3, "Club name must be at least 3 characters").max(40).optional(),
  tagline: z.string().trim().max(120).optional(),
  photoMandatory: z.boolean().optional(),
  regenerateInviteCode: z.boolean().optional().default(false),
});

export const JoinClubByCodeInputSchema = z.object({
  code: z.string().trim().min(2, "Invite code is required").max(64),
});

export const ClubDetailQuerySchema = z.object({
  window: TimeWindowSchema.default("month"),
});

export interface ClubInvitePreview {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly inviteCode: string;
  readonly photoMandatory: boolean;
  readonly memberCount: number;
  readonly unlockedFlavorsCount: number;
  readonly totalMonsterFlavors: number;
  readonly owner: Pick<
    Member,
    "id" | "displayName" | "handle" | "avatarColor" | "avatarUrl"
  > | null;
}

export interface ClubFlavorCountItem {
  readonly flavorId: string;
  readonly count: number;
  readonly rank: number;
  readonly championMemberId: string | null;
  readonly championCount: number;
}

export interface ClubMemberRanking {
  readonly memberId: string;
  readonly count: number;
  readonly rank: number;
  readonly crowns: number;
  readonly crownedFlavorIds: readonly string[];
}

export interface ClubDexItem {
  readonly flavorId: string;
  readonly count: number;
  readonly firstDiscovererId: string;
  readonly firstAt: string;
  readonly championId: string;
  readonly championCount: number;
}

export interface ClubDetailView {
  readonly club: Club;
  readonly members: readonly Member[];
  readonly window: TimeWindow;
  readonly leaderboard: readonly ClubMemberRanking[];
  readonly flavorCounts: readonly ClubFlavorCountItem[];
  readonly offBrandFlavorCounts: readonly ClubFlavorCountItem[];
  readonly dexProgress: DexProgress;
  readonly seriesProgress: readonly SeriesDexProgress[];
  readonly dexItems: readonly ClubDexItem[];
  readonly checkIns: readonly StoredCheckIn[];
}

export interface AssembleClubDetailInput {
  readonly club: Club;
  readonly members: readonly Member[];
  readonly flavors: readonly Flavor[];
  readonly checkIns: readonly StoredCheckIn[];
  readonly window: TimeWindow;
  readonly nowIso: string;
}

function canonicalIdsByBrand(flavors: readonly Flavor[], offBrand: boolean): ReadonlySet<string> {
  return new Set(
    flavors
      .filter((f) => f.catalogStatus === "canonical" && (f.brand !== "monster") === offBrand)
      .map((f) => f.id),
  );
}

function crownsByMemberFromCounts(
  flavorCounts: readonly ClubFlavorCountItem[],
): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const item of flavorCounts) {
    if (item.championMemberId === null) continue;
    const list = map.get(item.championMemberId);
    if (list === undefined) map.set(item.championMemberId, [item.flavorId]);
    else list.push(item.flavorId);
  }
  return map;
}

function buildClubLeaderboard(input: {
  readonly club: Club;
  readonly checkIns: readonly StoredCheckIn[];
  readonly window: TimeWindow;
  readonly nowIso: string;
  readonly flavorCounts: readonly ClubFlavorCountItem[];
}): readonly ClubMemberRanking[] {
  const counts = new Map(
    memberCounts(input.checkIns, { window: input.window, nowIso: input.nowIso }).map((m) => [
      m.memberId,
      m.count,
    ]),
  );
  const crowns = crownsByMemberFromCounts(input.flavorCounts);
  return input.club.memberIds
    .map((memberId) => {
      const crownedFlavorIds = crowns.get(memberId) ?? [];
      return {
        memberId,
        count: counts.get(memberId) ?? 0,
        crowns: crownedFlavorIds.length,
        crownedFlavorIds,
      };
    })
    .toSorted(
      (a, b) => b.count - a.count || b.crowns - a.crowns || a.memberId.localeCompare(b.memberId),
    )
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

function mapDexItems(dexMap: ReturnType<typeof clubDex>): readonly ClubDexItem[] {
  return [...dexMap].map(([flavorId, e]) => ({
    flavorId,
    count: e.count,
    firstDiscovererId: e.firstDiscovererId,
    firstAt: e.firstAt,
    championId: e.championId,
    championCount: e.championCount,
  }));
}

/** Projects a privacy-safe Club invite card from domain records. */
export function buildClubInvitePreviewProjection(input: {
  readonly club: Club;
  readonly checkIns: readonly DexCheckIn[];
  readonly flavors: readonly Flavor[];
  readonly owner: Member | null;
}): ClubInvitePreview {
  const canonical = input.flavors.filter(isCanonicalMonsterFlavor);
  const canonicalIds = canonical.length > 0 ? new Set(canonical.map((f) => f.id)) : undefined;
  return {
    id: input.club.id,
    name: input.club.name,
    tagline: input.club.tagline,
    inviteCode: input.club.inviteCode,
    photoMandatory: isPhotoMandatory(input.club),
    memberCount: input.club.memberIds.length,
    unlockedFlavorsCount: clubDex(input.checkIns, canonicalIds).size,
    totalMonsterFlavors: canonical.length,
    owner:
      input.owner === null
        ? null
        : {
            id: input.owner.id,
            displayName: input.owner.displayName,
            handle: input.owner.handle,
            avatarColor: input.owner.avatarColor,
            avatarUrl: input.owner.avatarUrl,
          },
  };
}

/** Computes windowed Club leaderboards, Flavor Champion crowns, flavor counts, and cooperative Dex. */
export function assembleClubDetailProjection(input: AssembleClubDetailInput): ClubDetailView {
  const canonicalMonster = input.flavors.filter(isCanonicalMonsterFlavor);
  const monsterIds = canonicalIdsByBrand(input.flavors, false);
  const dexMap = clubDex(input.checkIns, monsterIds);
  const opts = { window: input.window, nowIso: input.nowIso };
  const flavorCounts = clubFlavorCountsWithChampions(input.checkIns, {
    ...opts,
    offBrand: false,
    canonicalFlavorIds: monsterIds,
  });
  const offBrandFlavorCounts = clubFlavorCountsWithChampions(input.checkIns, {
    ...opts,
    offBrand: true,
    canonicalFlavorIds: canonicalIdsByBrand(input.flavors, true),
  });
  return {
    club: input.club,
    members: input.members,
    window: input.window,
    leaderboard: buildClubLeaderboard({
      club: input.club,
      checkIns: input.checkIns,
      window: input.window,
      nowIso: input.nowIso,
      flavorCounts,
    }),
    flavorCounts,
    offBrandFlavorCounts,
    dexProgress: dexProgress(dexMap, canonicalMonster),
    seriesProgress: groupDexBySeries(canonicalMonster, dexMap),
    dexItems: mapDexItems(dexMap),
    checkIns: input.checkIns,
  };
}
