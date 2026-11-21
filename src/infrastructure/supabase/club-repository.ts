import { z } from "zod";
import type { ClubRepository } from "@/application/ports";
import type { ClubInvitePreview } from "@/domain/club";
import type { Club, GroupShare, Member, StoredCheckIn } from "@/types/domain";
import {
  ClubMemberRowSchema,
  ClubRowSchema,
  mapClubMemberships,
  mapGroupShareRows,
  mapInvitePreviewRow,
  parseMemberProfiles,
  parseStoredCheckIns,
  type ClubRowResult,
  type ClubTableStore,
} from "./club-store";

const JoinedClubIdSchema = z.object({ club_id: z.string() });

function unwrapData(result: ClubRowResult, context: string): unknown {
  if (result.error !== null) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}

/** Supabase-backed repository for permanent Clubs, Memberships, and Group Shares. */
export class SupabaseClubRepository implements ClubRepository {
  public constructor(private readonly store: ClubTableStore) {}

  private async hydrateClubs(
    clubRowsRaw: readonly z.infer<typeof ClubRowSchema>[],
  ): Promise<readonly Club[]> {
    if (clubRowsRaw.length === 0) return [];
    const clubIds = clubRowsRaw.map((c) => c.id);
    const membersData = unwrapData(
      await this.store.listMemberRowsForClubs(clubIds),
      "Failed to load Club members",
    );
    const memberRows = z.array(ClubMemberRowSchema).parse(membersData);
    return mapClubMemberships(clubRowsRaw, memberRows);
  }

  public async listByMember(memberId: string): Promise<readonly Club[]> {
    const joinedData = unwrapData(
      await this.store.listJoinedClubIds(memberId),
      "Failed to list joined Clubs",
    );
    const ids = z
      .array(JoinedClubIdSchema)
      .parse(joinedData)
      .map((r) => r.club_id);
    if (ids.length === 0) return [];
    const clubData = unwrapData(await this.store.listClubRows(ids), "Failed to load Clubs");
    return this.hydrateClubs(z.array(ClubRowSchema).parse(clubData));
  }

  public async findById(clubId: string): Promise<Club | null> {
    const data = unwrapData(await this.store.findClubRowById(clubId), "Failed to load Club");
    if (data === null) return null;
    const hydrated = await this.hydrateClubs([ClubRowSchema.parse(data)]);
    return hydrated[0] ?? null;
  }

  public async findInvitePreview(code: string): Promise<ClubInvitePreview | null> {
    const data = unwrapData(
      await this.store.callInvitePreviewRpc(code),
      "Failed to load Club invite preview",
    );
    const rows = z.array(z.unknown()).parse(data);
    return rows[0] === undefined ? null : mapInvitePreviewRow(rows[0]);
  }

  public async createClub(club: Club, creatorId: string): Promise<Club> {
    const data = unwrapData(
      await this.store.insertClubAndAdmin(club, creatorId),
      "Failed to create Club",
    );
    const hydrated = await this.hydrateClubs([ClubRowSchema.parse(data)]);
    return hydrated[0] ?? club;
  }

  public async updateClub(club: Club): Promise<Club> {
    const data = unwrapData(await this.store.updateClubRow(club), "Failed to update Club settings");
    const hydrated = await this.hydrateClubs([ClubRowSchema.parse(data)]);
    return hydrated[0] ?? club;
  }

  public async joinByCode(code: string): Promise<Club | null> {
    const result = await this.store.callJoinByInviteRpc(code);
    if (result.error !== null) {
      if (result.error.code === "P0002") return null;
      throw new Error(`Failed to join Club: ${result.error.message}`);
    }
    const clubId = z.string().parse(result.data);
    return this.findById(clubId);
  }

  public async listMembersByIds(memberIds: readonly string[]): Promise<readonly Member[]> {
    if (memberIds.length === 0) return [];
    const data = unwrapData(
      await this.store.listMemberProfileRows(memberIds),
      "Failed to load Club member profiles",
    );
    return parseMemberProfiles(data);
  }

  public async createGroupShares(
    shares: readonly GroupShare[],
    sharedBy: string,
  ): Promise<readonly GroupShare[]> {
    if (shares.length === 0) return [];
    const rows = shares.map((s) => ({
      check_in_id: s.checkInId,
      target_type: s.targetType,
      target_id: s.targetId,
      shared_by: sharedBy,
    }));
    const data = unwrapData(
      await this.store.upsertGroupShareRows(rows),
      "Failed to share Check-In",
    );
    return mapGroupShareRows(data);
  }

  public async listClubCheckIns(clubId: string): Promise<readonly StoredCheckIn[]> {
    const shareData = unwrapData(
      await this.store.listClubShareRows(clubId),
      "Failed to list Club Group Shares",
    );
    const ids = [...new Set(mapGroupShareRows(shareData).map((s) => s.checkInId))];
    if (ids.length === 0) return [];
    const checkInData = unwrapData(
      await this.store.listCheckInRowsByIds(ids),
      "Failed to load Club Check-Ins",
    );
    return parseStoredCheckIns(checkInData);
  }
}
