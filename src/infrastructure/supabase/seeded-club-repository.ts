import type { ClubRepository } from "@/application/ports";
import { MONSTER_FLAVORS } from "@/data/flavors";
import { CLUBS, MEMBERS } from "@/data/mock-data";
import { generateSeedWorld } from "@/data/seed";
import { buildClubInvitePreviewProjection, type ClubInvitePreview } from "@/domain/club";
import type { Club, GroupShare, Member, StoredCheckIn } from "@/types/domain";

/** Seeded read-only ClubRepository used only when Supabase env vars are absent. */
export class SeededClubRepository implements ClubRepository {
  private readonly world = generateSeedWorld();

  private findByCodeInternal(code: string): Club | null {
    const needle = code.trim().toLowerCase();
    return CLUBS.find((c) => c.inviteCode.toLowerCase() === needle) ?? null;
  }

  public async listByMember(memberId: string): Promise<readonly Club[]> {
    return CLUBS.filter((c) => c.memberIds.includes(memberId));
  }

  public async findById(clubId: string): Promise<Club | null> {
    return CLUBS.find((c) => c.id === clubId) ?? null;
  }

  public async findInvitePreview(code: string): Promise<ClubInvitePreview | null> {
    const club = this.findByCodeInternal(code);
    if (club === null) return null;
    const ids = new Set(
      this.world.shares
        .filter((s) => s.targetType === "club" && s.targetId === club.id)
        .map((s) => s.checkInId),
    );
    const owner = MEMBERS.find((m) => m.id === club.adminIds[0]) ?? null;
    return buildClubInvitePreviewProjection({
      club,
      checkIns: this.world.checkIns.filter((c) => ids.has(c.id)),
      flavors: MONSTER_FLAVORS,
      owner,
    });
  }

  public async createClub(club: Club): Promise<Club> {
    return club;
  }
  public async updateClub(club: Club): Promise<Club> {
    return club;
  }
  public async joinByCode(code: string): Promise<Club | null> {
    return this.findByCodeInternal(code);
  }
  public async listMembersByIds(memberIds: readonly string[]): Promise<readonly Member[]> {
    const idSet = new Set(memberIds);
    return MEMBERS.filter((m) => idSet.has(m.id));
  }
  public async createGroupShares(shares: readonly GroupShare[]): Promise<readonly GroupShare[]> {
    return shares;
  }
  public async listClubCheckIns(): Promise<readonly StoredCheckIn[]> {
    return [];
  }
}
