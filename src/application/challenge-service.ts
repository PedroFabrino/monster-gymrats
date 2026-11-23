import {
  assembleChallengeDetailProjection,
  buildChallengeSlug,
  buildChallengeSummary,
  ChallengeIdSchema,
  CreateChallengeInputSchema,
  EnrollChallengeInputSchema,
  type ChallengeDetailView,
  type ChallengeRecord,
} from "@/domain/challenge";
import { idToken } from "@/domain/club";
import type { Challenge, Club } from "@/types/domain";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  ChallengeRepository,
  Clock,
  ClubRepository,
  IdGenerator,
  NotificationDispatcher,
} from "./ports";
import { parseValidatedInput } from "./validation";

export interface ChallengeServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly challenges: ChallengeRepository;
  readonly clubs: ClubRepository;
  readonly catalog: CatalogRepository;
  readonly notifications?: NotificationDispatcher;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

function requireValidChallengeId(rawId: string): string {
  const parsed = ChallengeIdSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new ValidationError("Invalid Challenge ID", { id: ["Invalid Challenge ID"] });
  }
  return parsed.data;
}

/** Merges explicit Challenge participants and enrolled Club member lists into unique IDs. */
export function resolveChallengeParticipantIds(input: {
  readonly explicitMemberIds: readonly string[];
  readonly enrolledClubs: readonly Club[];
}): readonly string[] {
  const unique = new Set<string>(input.explicitMemberIds);
  for (const club of input.enrolledClubs) {
    for (const memberId of club.memberIds) unique.add(memberId);
  }
  return [...unique];
}

/** Coordinates Club and Community Challenge creation, enrollment, and deterministic standings. */
export class ChallengeService {
  public constructor(private readonly deps: ChallengeServiceDeps) {}

  private async requireUserId(): Promise<string> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    return user.id;
  }

  private async assertCanCreate(
    userId: string,
    scope: "club" | "community",
    clubId: string | null,
  ): Promise<void> {
    if (scope === "community") {
      if (!(await this.deps.challenges.isPlatformAdmin(userId))) {
        throw new UnauthorizedError("Only platform admins can create Community Challenges");
      }
      return;
    }
    if (clubId === null) throw new ValidationError("Club is required", { clubId: ["Required"] });
    const club = await this.deps.clubs.findById(clubId);
    if (club === null) throw new NotFoundError("Target Club was not found");
    if (!club.adminIds.includes(userId)) {
      throw new UnauthorizedError("Only Club admins can create private Club Challenges");
    }
  }

  private async requireVisibleChallenge(
    challengeId: string,
    userId: string,
  ): Promise<ChallengeRecord> {
    const validId = requireValidChallengeId(challengeId);
    const record = await this.deps.challenges.findById(validId);
    if (record === null) throw new NotFoundError("Challenge was not found");
    if (record.scope === "community") return record;
    if (record.clubId === null) throw new NotFoundError("Challenge Club was not found");
    const club = await this.deps.clubs.findById(record.clubId);
    if (club === null || !club.memberIds.includes(userId)) {
      throw new UnauthorizedError("Only Club members can access this private Club Challenge");
    }
    return record;
  }

  public async listChallenges(): Promise<readonly Challenge[]> {
    const userId = await this.requireUserId();
    return this.deps.challenges.listVisibleForMember(userId);
  }

  private async notifyClubChallengeStarted(input: {
    readonly challengeId: string;
    readonly challengeName: string;
    readonly clubId: string;
    readonly actorId: string;
  }): Promise<void> {
    if (this.deps.notifications === undefined) return;
    const club = await this.deps.clubs.findById(input.clubId);
    if (club === null) return;
    const members = await this.deps.clubs.listMembersByIds([input.actorId]);
    await Promise.allSettled([
      this.deps.notifications.dispatchEvent({
        kind: "recap",
        phase: "started",
        actorId: input.actorId,
        actorName: members[0]?.displayName ?? "Club admin",
        challengeId: input.challengeId,
        challengeName: input.challengeName,
        clubId: club.id,
        recipientIds: club.memberIds,
      }),
    ]);
  }

  public async createChallenge(rawInput: unknown): Promise<Challenge> {
    const userId = await this.requireUserId();
    const input = parseValidatedInput(
      CreateChallengeInputSchema,
      rawInput,
      "Invalid Challenge input",
    );
    await this.assertCanCreate(userId, input.scope, input.clubId);
    const id = buildChallengeSlug(input.name, input.scope, idToken(this.deps.ids.nextId()));
    const created = await this.deps.challenges.createChallenge({
      id,
      name: input.name,
      scope: input.scope,
      clubId: input.clubId,
      brandRule: input.brandRule,
      scoring: input.scoring,
      dailyPointCap: input.dailyPointCap,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      createdBy: userId,
    });
    if (created.scope === "club" && created.clubId !== null) {
      await this.notifyClubChallengeStarted({
        challengeId: created.id,
        challengeName: created.name,
        clubId: created.clubId,
        actorId: userId,
      });
    }
    return created;
  }

  public async enrollInChallenge(
    challengeId: string,
    rawInput: unknown,
  ): Promise<ChallengeDetailView> {
    const userId = await this.requireUserId();
    const record = await this.requireVisibleChallenge(challengeId, userId);
    const input = parseValidatedInput(
      EnrollChallengeInputSchema,
      rawInput,
      "Invalid enrollment input",
    );
    if (input.clubId !== null) {
      await this.enrollClub({ record, clubId: input.clubId, userId, enrolled: input.enrolled });
    } else {
      await this.deps.challenges.setMemberEnrollment({
        challengeId: record.id,
        memberId: userId,
        enrolled: input.enrolled,
      });
    }
    return this.buildDetailForUser(record, userId);
  }

  private async enrollClub(input: {
    readonly record: ChallengeRecord;
    readonly clubId: string;
    readonly userId: string;
    readonly enrolled: boolean;
  }): Promise<void> {
    if (input.record.scope !== "community") {
      throw new ValidationError("Only Community Challenges support Club vs. Club enrollment", {
        clubId: ["Cannot enroll another Club into a private Club Challenge"],
      });
    }
    const club = await this.deps.clubs.findById(input.clubId);
    if (club === null) throw new NotFoundError("Target Club was not found");
    if (!club.adminIds.includes(input.userId)) {
      throw new UnauthorizedError("Only Club admins can enroll a whole Club");
    }
    await this.deps.challenges.setClubEnrollment({
      challengeId: input.record.id,
      clubId: club.id,
      enrolledBy: input.userId,
      enrolled: input.enrolled,
    });
    if (input.enrolled) {
      await this.notifyClubChallengeStarted({
        challengeId: input.record.id,
        challengeName: input.record.name,
        clubId: club.id,
        actorId: input.userId,
      });
    }
  }

  public async getChallengeDetail(challengeId: string): Promise<ChallengeDetailView> {
    const userId = await this.requireUserId();
    const record = await this.requireVisibleChallenge(challengeId, userId);
    return this.buildDetailForUser(record, userId);
  }

  private async buildDetailForUser(
    record: ChallengeRecord,
    userId: string,
  ): Promise<ChallengeDetailView> {
    const [explicitMembers, enrolledClubIds, checkIns, flavors] = await Promise.all([
      this.deps.challenges.listParticipantMemberIds(record.id),
      this.deps.challenges.listEnrolledClubIds(record.id),
      this.deps.challenges.listChallengeCheckIns(record.id),
      this.deps.catalog.listFlavors(),
    ]);
    const enrolledClubs =
      enrolledClubIds.length === 0
        ? []
        : await this.deps.challenges.findClubsByIds(enrolledClubIds);
    const participantIds = resolveChallengeParticipantIds({
      explicitMemberIds: explicitMembers,
      enrolledClubs,
    });
    const participantSet = new Set(participantIds);
    const lookupIds = [...new Set([...participantIds, userId])];
    const allMembers = await this.deps.clubs.listMembersByIds(lookupIds);
    const participantMembers = allMembers.filter((m) => participantSet.has(m.id));
    const viewerTimezone = allMembers.find((m) => m.id === userId)?.timezone;
    const challenge = buildChallengeSummary({
      record,
      playerCount: participantIds.length,
      joined: participantSet.has(userId),
    });
    return assembleChallengeDetailProjection({
      challenge,
      participantMembers,
      enrolledClubs,
      checkIns,
      flavors,
      viewerMemberId: userId,
      viewerTimezone,
      nowIso: this.deps.clock.nowIso(),
    });
  }
}
