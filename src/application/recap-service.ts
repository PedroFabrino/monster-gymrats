import {
  assembleChallengeDetailProjection,
  ChallengeIdSchema,
  type ChallengeRecord,
} from "@/domain/challenge";
import { buildChallengeRecap, type ChallengeRecapCard } from "@/domain/challenge-recap";
import {
  buildClubWrappedRecap,
  buildPersonalWrappedRecap,
  WrappedRecapQuerySchema,
  type WrappedPeriod,
  type WrappedRecapCard,
} from "@/domain/recap";
import type { Challenge, Member } from "@/types/domain";
import { resolveChallengeParticipantIds } from "./challenge-service";
import { collectFieldErrors, NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  ChallengeRepository,
  CheckInRepository,
  Clock,
  ClubRepository,
  MemberProfileRepository,
  NotificationDispatcher,
  NotificationDispatchSummary,
} from "./ports";

export interface RecapServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly profiles: MemberProfileRepository;
  readonly catalog: CatalogRepository;
  readonly checkIns: CheckInRepository;
  readonly clubs: ClubRepository;
  readonly challenges: ChallengeRepository;
  readonly notifications?: NotificationDispatcher;
  readonly clock: Clock;
}

function fallbackMember(userId: string): Member {
  return {
    id: userId,
    displayName: "You",
    handle: "member",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  };
}

/** Assembles Personal/Club Wrapped and Challenge Recap cards and completion dispatches. */
export class RecapService {
  public constructor(private readonly deps: RecapServiceDeps) {}

  private async requireUserId(): Promise<string> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    return user.id;
  }

  public async getWrappedRecap(rawQuery: unknown): Promise<WrappedRecapCard> {
    const userId = await this.requireUserId();
    const parsed = WrappedRecapQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new ValidationError("Invalid Wrapped recap query", collectFieldErrors(parsed.error));
    }
    const { scope, period, clubId } = parsed.data;
    return scope === "club"
      ? this.buildClubWrapped(userId, clubId ?? "", period)
      : this.buildPersonalWrapped(userId, period);
  }

  private async buildPersonalWrapped(
    userId: string,
    period: WrappedPeriod,
  ): Promise<WrappedRecapCard> {
    const [profile, flavors, checkIns, joinedClubs] = await Promise.all([
      this.deps.profiles.findById(userId),
      this.deps.catalog.listFlavors(),
      this.deps.checkIns.listByMember(userId),
      this.deps.clubs.listByMember(userId),
    ]);
    const clubCheckIns = await Promise.all(
      joinedClubs.map((club) => this.deps.clubs.listClubCheckIns(club.id)),
    );
    const clubDetails = joinedClubs.map((club, index) => ({
      club,
      checkIns: clubCheckIns[index] ?? [],
    }));
    return buildPersonalWrappedRecap({
      member: profile ?? fallbackMember(userId),
      period,
      nowIso: this.deps.clock.nowIso(),
      checkIns,
      clubDetails,
      flavors,
    });
  }

  private async buildClubWrapped(
    userId: string,
    clubId: string,
    period: WrappedPeriod,
  ): Promise<WrappedRecapCard> {
    const club = await this.deps.clubs.findById(clubId);
    if (club === null) throw new NotFoundError("Club was not found");
    if (!club.memberIds.includes(userId)) {
      throw new UnauthorizedError("Only Club members can view this Club Wrapped recap");
    }
    const [members, checkIns, flavors] = await Promise.all([
      this.deps.clubs.listMembersByIds(club.memberIds),
      this.deps.clubs.listClubCheckIns(club.id),
      this.deps.catalog.listFlavors(),
    ]);
    return buildClubWrappedRecap({
      club,
      members,
      period,
      nowIso: this.deps.clock.nowIso(),
      checkIns,
      flavors,
    });
  }

  private async requireVisibleChallenge(
    rawChallengeId: string,
    userId: string,
  ): Promise<ChallengeRecord> {
    const parsed = ChallengeIdSchema.safeParse(rawChallengeId);
    if (!parsed.success) {
      throw new ValidationError("Invalid Challenge ID", { id: ["Invalid Challenge ID"] });
    }
    const record = await this.deps.challenges.findById(parsed.data);
    if (record === null) throw new NotFoundError("Challenge was not found");
    if (record.scope === "community") return record;
    if (record.clubId === null) throw new NotFoundError("Challenge Club was not found");
    const club = await this.deps.clubs.findById(record.clubId);
    if (club === null || !club.memberIds.includes(userId)) {
      throw new UnauthorizedError("Only Club members can access this Challenge Recap");
    }
    return record;
  }

  private async loadChallengeRecapState(record: ChallengeRecord, userId: string) {
    const [explicitMembers, enrolledClubIds, challengeCheckIns, flavors, club] = await Promise.all([
      this.deps.challenges.listParticipantMemberIds(record.id),
      this.deps.challenges.listEnrolledClubIds(record.id),
      this.deps.challenges.listChallengeCheckIns(record.id),
      this.deps.catalog.listFlavors(),
      record.clubId === null ? Promise.resolve(null) : this.deps.clubs.findById(record.clubId),
    ]);
    const enrolledClubs =
      enrolledClubIds.length === 0
        ? []
        : await this.deps.challenges.findClubsByIds(enrolledClubIds);
    const participantIds = resolveChallengeParticipantIds({
      explicitMemberIds: explicitMembers,
      enrolledClubs,
    });
    const members = await this.deps.clubs.listMembersByIds([
      ...new Set([...participantIds, userId]),
    ]);
    const participantSet = new Set(participantIds);
    return {
      participantIds,
      participantMembers: members.filter((m) => participantSet.has(m.id)),
      enrolledClubs,
      challengeCheckIns,
      flavors,
      clubName: club?.name ?? null,
      viewerTimezone: members.find((m) => m.id === userId)?.timezone,
    };
  }

  public async getChallengeRecap(rawChallengeId: string): Promise<ChallengeRecapCard> {
    const userId = await this.requireUserId();
    const record = await this.requireVisibleChallenge(rawChallengeId, userId);
    return this.assembleRecapForUser(record, userId);
  }

  private async assembleRecapForUser(
    record: ChallengeRecord,
    userId: string,
  ): Promise<ChallengeRecapCard> {
    const state = await this.loadChallengeRecapState(record, userId);
    const nowIso = this.deps.clock.nowIso();
    const challenge: Challenge = {
      id: record.id,
      name: record.name,
      scope: record.scope,
      clubId: record.clubId,
      brandRule: record.brandRule,
      scoring: record.scoring,
      dailyPointCap: record.dailyPointCap,
      startsAt: record.startsAt,
      endsAt: record.endsAt,
      playerCount: state.participantIds.length,
      joined: state.participantIds.includes(userId),
    };
    const detail = assembleChallengeDetailProjection({
      challenge,
      participantMembers: state.participantMembers,
      enrolledClubs: state.enrolledClubs,
      checkIns: state.challengeCheckIns,
      flavors: state.flavors,
      viewerMemberId: userId,
      viewerTimezone: state.viewerTimezone,
      nowIso,
    });
    return buildChallengeRecap({
      detail,
      checkIns: state.challengeCheckIns,
      participants: state.participantMembers,
      flavors: state.flavors,
      clubName: state.clubName,
      viewerMemberId: userId,
      nowIso,
    });
  }

  private async resolveCompletedRecipients(record: ChallengeRecord): Promise<readonly string[]> {
    const [explicitMembers, enrolledClubIds] = await Promise.all([
      this.deps.challenges.listParticipantMemberIds(record.id),
      this.deps.challenges.listEnrolledClubIds(record.id),
    ]);
    const enrolledClubs =
      enrolledClubIds.length === 0
        ? []
        : await this.deps.challenges.findClubsByIds(enrolledClubIds);
    return resolveChallengeParticipantIds({
      explicitMemberIds: explicitMembers,
      enrolledClubs,
    });
  }

  public async dispatchChallengeCompletionRecap(rawChallengeId: string): Promise<{
    readonly recap: ChallengeRecapCard;
    readonly delivery: NotificationDispatchSummary;
  }> {
    const userId = await this.requireUserId();
    const record = await this.requireVisibleChallenge(rawChallengeId, userId);
    const recap = await this.assembleRecapForUser(record, userId);
    if (!recap.completed) {
      throw new ValidationError("Challenge has not completed yet", {
        challengeId: ["Challenge is still active"],
      });
    }
    const recipientIds = await this.resolveCompletedRecipients(record);
    if (!recipientIds.includes(userId) && !(await this.deps.challenges.isPlatformAdmin(userId))) {
      throw new UnauthorizedError("Only Challenge participants can trigger completion recaps");
    }
    if (this.deps.notifications === undefined || recipientIds.length === 0) {
      return {
        recap,
        delivery: {
          eligibleRecipients: 0,
          insertedCount: 0,
          pushedCount: 0,
          prunedCount: 0,
          failedCount: 0,
        },
      };
    }
    const delivery = await this.deps.notifications.dispatchEvent({
      kind: "recap",
      phase: "completed",
      actorId: null,
      challengeId: recap.challenge.id,
      challengeName: recap.challenge.name,
      clubId: recap.challenge.clubId,
      winnerName: recap.winner?.displayName,
      recipientIds,
    });
    return { recap, delivery };
  }
}
