import { buildChallengeSummary, type ChallengeRecord } from "@/domain/challenge";
import type { EligibilityCheckIn } from "@/domain/eligibility";
import type { Challenge, Club } from "@/types/domain";
import type { ChallengeRepository } from "./challenge-ports";
import type { FakeClubRepository } from "./test-club-fake";
import type { FakeCheckInRepository } from "./test-fakes";

/** In-memory ChallengeRepository fake backed by sibling test-fake repositories. */
export class FakeChallengeRepository implements ChallengeRepository {
  public readonly challenges = new Map<string, ChallengeRecord>();
  public readonly participantIds = new Map<string, Set<string>>();
  public readonly clubIds = new Map<string, Set<string>>();
  public readonly platformAdminIds = new Set<string>();

  public constructor(
    private readonly deps: {
      readonly clubs?: FakeClubRepository;
      readonly checkIns?: FakeCheckInRepository;
    } = {},
  ) {}

  private clubMemberIds(clubId: string): readonly string[] {
    return this.deps.clubs?.clubs.get(clubId)?.memberIds ?? [];
  }

  private playerIdsForChallenge(record: ChallengeRecord): Set<string> {
    const players = new Set(this.participantIds.get(record.id) ?? []);
    for (const cid of this.clubIds.get(record.id) ?? []) {
      for (const memberId of this.clubMemberIds(cid)) players.add(memberId);
    }
    return players;
  }

  private isVisible(record: ChallengeRecord, memberId: string): boolean {
    if (record.scope === "community") return true;
    return record.clubId !== null && this.clubMemberIds(record.clubId).includes(memberId);
  }

  public async isPlatformAdmin(memberId: string): Promise<boolean> {
    return this.platformAdminIds.has(memberId);
  }

  public async listVisibleForMember(memberId: string): Promise<readonly Challenge[]> {
    return [...this.challenges.values()]
      .filter((record) => this.isVisible(record, memberId))
      .map((record) => {
        const players = this.playerIdsForChallenge(record);
        return buildChallengeSummary({
          record,
          playerCount: players.size,
          joined: players.has(memberId),
        });
      });
  }

  public async findById(challengeId: string): Promise<ChallengeRecord | null> {
    return this.challenges.get(challengeId) ?? null;
  }

  public async createChallenge(record: ChallengeRecord): Promise<Challenge> {
    this.challenges.set(record.id, record);
    this.participantIds.set(record.id, new Set([record.createdBy]));
    return buildChallengeSummary({ record, playerCount: 1, joined: true });
  }

  public async listParticipantMemberIds(challengeId: string): Promise<readonly string[]> {
    return [...(this.participantIds.get(challengeId) ?? [])];
  }

  public async listEnrolledClubIds(challengeId: string): Promise<readonly string[]> {
    return [...(this.clubIds.get(challengeId) ?? [])];
  }

  public async findClubsByIds(clubIds: readonly string[]): Promise<readonly Club[]> {
    if (this.deps.clubs === undefined) return [];
    const wanted = new Set(clubIds);
    return [...this.deps.clubs.clubs.values()].filter((c) => wanted.has(c.id));
  }

  public async setMemberEnrollment(input: {
    readonly challengeId: string;
    readonly memberId: string;
    readonly enrolled: boolean;
  }): Promise<void> {
    const current = this.participantIds.get(input.challengeId) ?? new Set<string>();
    if (input.enrolled) current.add(input.memberId);
    else current.delete(input.memberId);
    this.participantIds.set(input.challengeId, current);
  }

  public async setClubEnrollment(input: {
    readonly challengeId: string;
    readonly clubId: string;
    readonly enrolledBy: string;
    readonly enrolled: boolean;
  }): Promise<void> {
    const current = this.clubIds.get(input.challengeId) ?? new Set<string>();
    if (input.enrolled) current.add(input.clubId);
    else current.delete(input.clubId);
    this.clubIds.set(input.challengeId, current);
  }

  public async listChallengeCheckIns(challengeId: string): Promise<readonly EligibilityCheckIn[]> {
    if (this.deps.clubs === undefined || this.deps.checkIns === undefined) return [];
    const ids = new Set(
      this.deps.clubs.shares
        .filter((s) => s.targetType === "challenge" && s.targetId === challengeId)
        .map((s) => s.checkInId),
    );
    return this.deps.checkIns.records.filter((r) => ids.has(r.id));
  }
}
