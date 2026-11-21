import { isPhotoMandatory } from "@/domain/club";
import { brandAllowed, isChallengeActiveAt } from "@/domain/eligibility";
import type { BrandId, GroupShare } from "@/types/domain";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type { ChallengeRepository, ClubRepository } from "./ports";

/** Ensures target Clubs exist, user is a member, and photo policy is satisfied. */
export async function assertJoinedClubs(input: {
  readonly clubs: ClubRepository | undefined;
  readonly clubIds: readonly string[];
  readonly userId: string;
  readonly unverified: boolean;
}): Promise<void> {
  if (input.clubIds.length === 0 || input.clubs === undefined) return;
  const repo = input.clubs;
  const found = await Promise.all(input.clubIds.map((id) => repo.findById(id)));
  for (const club of found) {
    if (club === null) throw new NotFoundError("Target Club was not found");
    if (!club.memberIds.includes(input.userId)) {
      throw new UnauthorizedError("Cannot share Check-In to a Club you have not joined");
    }
    if (input.unverified && isPhotoMandatory(club)) {
      throw new ValidationError("Club requires a verified can photo", {
        clubIds: ["Selected Club requires a verified can photo"],
      });
    }
  }
}

async function isMemberEligibleForChallenge(input: {
  readonly challenges: ChallengeRepository;
  readonly challengeId: string;
  readonly scope: "club" | "community";
  readonly clubId: string | null;
  readonly userId: string;
  readonly joinedClubIds: ReadonlySet<string>;
}): Promise<boolean> {
  if (input.scope === "club" && (input.clubId === null || !input.joinedClubIds.has(input.clubId))) {
    return false;
  }
  const [participants, enrolledClubs] = await Promise.all([
    input.challenges.listParticipantMemberIds(input.challengeId),
    input.challenges.listEnrolledClubIds(input.challengeId),
  ]);
  return (
    participants.includes(input.userId) || enrolledClubs.some((id) => input.joinedClubIds.has(id))
  );
}

function validateResolvedChallenge(input: {
  readonly challenge: Awaited<ReturnType<ChallengeRepository["findById"]>>;
  readonly enrolled: boolean | undefined;
  readonly brand: BrandId;
  readonly consumedAt: string;
}): void {
  if (input.challenge === null) throw new NotFoundError("Target Challenge was not found");
  if (!input.enrolled) {
    throw new UnauthorizedError("Join this Challenge before sharing Check-Ins to it");
  }
  if (!isChallengeActiveAt(input.challenge, input.consumedAt)) {
    throw new ValidationError("Check-In timestamp is outside the Challenge window", {
      challengeIds: ["Selected Challenge is not active for this Check-In timestamp"],
    });
  }
  if (!brandAllowed(input.challenge, input.brand)) {
    throw new ValidationError("Off-Brand Check-In cannot score in a Monster-only Challenge", {
      challengeIds: ["Selected Challenge accepts Monster Energy Check-Ins only"],
    });
  }
}

/** Validates target Challenges concurrently for participation, active dates, and brand scope. */
export async function assertEligibleChallenges(input: {
  readonly challenges: ChallengeRepository | undefined;
  readonly clubs: ClubRepository | undefined;
  readonly challengeIds: readonly string[];
  readonly userId: string;
  readonly brand: BrandId;
  readonly consumedAt: string;
}): Promise<void> {
  if (input.challengeIds.length === 0 || input.challenges === undefined) return;
  const repo = input.challenges;
  const [joinedClubs, foundChallenges] = await Promise.all([
    input.clubs === undefined ? Promise.resolve([]) : input.clubs.listByMember(input.userId),
    Promise.all(input.challengeIds.map((id) => repo.findById(id))),
  ]);
  const joinedClubIds = new Set(joinedClubs.map((c) => c.id));
  const resolved = foundChallenges.map((c) => {
    if (c === null) throw new NotFoundError("Target Challenge was not found");
    return c;
  });
  const eligibleFlags = await Promise.all(
    resolved.map((c) =>
      isMemberEligibleForChallenge({
        challenges: repo,
        challengeId: c.id,
        scope: c.scope,
        clubId: c.clubId,
        userId: input.userId,
        joinedClubIds,
      }),
    ),
  );
  resolved.forEach((challenge, idx) =>
    validateResolvedChallenge({
      challenge,
      enrolled: eligibleFlags[idx],
      brand: input.brand,
      consumedAt: input.consumedAt,
    }),
  );
}

/** Projects one canonical Check-In to Club and Challenge Group Share rows without double-counting. */
export async function fanOutGroupShares(input: {
  readonly clubs: ClubRepository | undefined;
  readonly checkInId: string;
  readonly clubIds: readonly string[];
  readonly challengeIds: readonly string[];
  readonly userId: string;
}): Promise<readonly GroupShare[]> {
  const clubShares: readonly GroupShare[] = input.clubIds.map((targetId) => ({
    checkInId: input.checkInId,
    targetType: "club",
    targetId,
  }));
  const challengeShares: readonly GroupShare[] = input.challengeIds.map((targetId) => ({
    checkInId: input.checkInId,
    targetType: "challenge",
    targetId,
  }));
  const pending = [...clubShares, ...challengeShares];
  if (pending.length === 0) return [];
  if (input.clubs === undefined) return pending;
  return input.clubs.createGroupShares(pending, input.userId);
}
