import { buildClubInvitePreviewProjection, type ClubInvitePreview } from "@/domain/club";
import type { Club, GroupShare, Member, StoredCheckIn } from "@/types/domain";
import type { ClubRepository } from "./ports";
import type {
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
} from "./test-fakes";

/** In-memory ClubRepository fake backed by sibling test-fake repositories. */
export class FakeClubRepository implements ClubRepository {
  public readonly clubs = new Map<string, Club>();
  public readonly shares: GroupShare[] = [];

  public constructor(
    private readonly deps: {
      readonly checkIns?: FakeCheckInRepository;
      readonly profiles?: FakeMemberProfileRepository;
      readonly catalog?: FakeCatalogRepository;
    } = {},
  ) {}

  public async listByMember(memberId: string): Promise<readonly Club[]> {
    return [...this.clubs.values()].filter((c) => c.memberIds.includes(memberId));
  }

  public async findById(clubId: string): Promise<Club | null> {
    return this.clubs.get(clubId) ?? null;
  }

  private findByCodeInternal(code: string): Club | null {
    const needle = code.trim().toLowerCase();
    return [...this.clubs.values()].find((c) => c.inviteCode.toLowerCase() === needle) ?? null;
  }

  public async findInvitePreview(code: string): Promise<ClubInvitePreview | null> {
    const club = this.findByCodeInternal(code);
    if (club === null) return null;
    const flavors = (await this.deps.catalog?.listFlavors()) ?? [];
    const checkIns = await this.listClubCheckIns(club.id);
    const ownerId = club.adminIds[0];
    const owner =
      ownerId === undefined
        ? null
        : await (this.deps.profiles?.findById(ownerId) ?? Promise.resolve(null));
    return buildClubInvitePreviewProjection({ club, checkIns, flavors, owner });
  }

  public async createClub(club: Club): Promise<Club> {
    this.clubs.set(club.id, club);
    return club;
  }

  public async updateClub(club: Club): Promise<Club> {
    this.clubs.set(club.id, club);
    return club;
  }

  public async joinByCode(code: string, memberId: string): Promise<Club | null> {
    const existing = this.findByCodeInternal(code);
    if (existing === null) return null;
    if (existing.memberIds.includes(memberId)) return existing;
    const updated: Club = { ...existing, memberIds: [...existing.memberIds, memberId] };
    this.clubs.set(updated.id, updated);
    return updated;
  }

  public async listMembersByIds(memberIds: readonly string[]): Promise<readonly Member[]> {
    if (memberIds.length === 0 || this.deps.profiles === undefined) return [];
    const profiles = await Promise.all(
      memberIds.map((id) => this.deps.profiles?.findById(id) ?? Promise.resolve(null)),
    );
    return profiles.flatMap((m) => (m === null ? [] : [m]));
  }

  public async createGroupShares(shares: readonly GroupShare[]): Promise<readonly GroupShare[]> {
    for (const share of shares) {
      const exists = this.shares.some(
        (s) =>
          s.checkInId === share.checkInId &&
          s.targetType === share.targetType &&
          s.targetId === share.targetId,
      );
      if (!exists) this.shares.push(share);
    }
    return shares;
  }

  public findCheckInById(checkInId: string): StoredCheckIn | null {
    return this.deps.checkIns?.records.find((r) => r.id === checkInId) ?? null;
  }

  public markCheckInVoided(checkInId: string): StoredCheckIn | null {
    const records = this.deps.checkIns?.records;
    if (records === undefined) return null;
    const idx = records.findIndex((r) => r.id === checkInId);
    const existing = records[idx];
    if (idx < 0 || existing === undefined) return null;
    const updated: StoredCheckIn = { ...existing, status: "voided" };
    records[idx] = updated;
    return updated;
  }

  public async listClubCheckIns(clubId: string): Promise<readonly StoredCheckIn[]> {
    if (this.deps.checkIns === undefined) return [];
    const ids = new Set(
      this.shares
        .filter((s) => s.targetType === "club" && s.targetId === clubId)
        .map((s) => s.checkInId),
    );
    return this.deps.checkIns.records.filter((r) => ids.has(r.id));
  }
}
