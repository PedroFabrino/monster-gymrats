import { describe, expect, it } from "vitest";
import type { ChallengeRecord } from "@/domain/challenge";
import type { Club } from "@/types/domain";
import { assertEligibleChallenges, fanOutGroupShares } from "./check-in-share-targets";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import { FakeChallengeRepository } from "./test-challenge-fake";
import { FakeClubRepository } from "./test-club-fake";

const CLUB_ALPHA: Club = {
  id: "club-alpha",
  name: "Alpha Rats",
  inviteCode: "ALPHA1",
  memberIds: ["u-1", "u-2"],
  adminIds: ["u-1"],
  tagline: "Morning cans",
};

const CLUB_BETA: Club = {
  id: "club-beta",
  name: "Beta Rats",
  inviteCode: "BETA01",
  memberIds: ["u-3"],
  adminIds: ["u-3"],
  tagline: "Night crew",
};

const CLUB_CHALLENGE: ChallengeRecord = {
  id: "ch-club",
  name: "Alpha Total Cans",
  scope: "club",
  clubId: CLUB_ALPHA.id,
  brandRule: "monster_only",
  scoring: "total_cans",
  dailyPointCap: 1,
  startsAt: "2026-11-10T00:00:00.000Z",
  endsAt: "2026-11-25T00:00:00.000Z",
  createdBy: "u-1",
};

const COMMUNITY_MULTI: ChallengeRecord = {
  id: "ch-community-multi",
  name: "Open Caffeine Clash",
  scope: "community",
  clubId: null,
  brandRule: "multi_brand",
  scoring: "flavor_hunter",
  dailyPointCap: 1,
  startsAt: "2026-11-10T00:00:00.000Z",
  endsAt: "2026-11-25T00:00:00.000Z",
  createdBy: "u-admin",
};

async function makeFixture() {
  const clubs = new FakeClubRepository();
  await clubs.createClub(CLUB_ALPHA);
  await clubs.createClub(CLUB_BETA);
  const challenges = new FakeChallengeRepository({ clubs });
  await challenges.createChallenge(CLUB_CHALLENGE);
  await challenges.createChallenge(COMMUNITY_MULTI);
  return { clubs, challenges };
}

describe("assertEligibleChallenges", () => {
  it("throws NotFoundError when target Challenge does not exist", async () => {
    const { clubs, challenges } = await makeFixture();
    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: ["ch-missing"],
        userId: "u-1",
        brand: "monster",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).rejects.toThrowError(NotFoundError);
  });

  it("requires explicit Challenge enrollment even for a Member of the host Club", async () => {
    const { clubs, challenges } = await makeFixture();
    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [CLUB_CHALLENGE.id],
        userId: "u-2",
        brand: "monster",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).rejects.toThrowError(UnauthorizedError);

    await challenges.setMemberEnrollment({
      challengeId: CLUB_CHALLENGE.id,
      memberId: "u-2",
      enrolled: true,
    });
    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [CLUB_CHALLENGE.id],
        userId: "u-2",
        brand: "monster",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).resolves.toBeUndefined();
  });

  it("allows Community Challenge participation via enrolled Club and rejects unjoined users", async () => {
    const { clubs, challenges } = await makeFixture();
    await challenges.setClubEnrollment({
      challengeId: COMMUNITY_MULTI.id,
      clubId: CLUB_ALPHA.id,
      enrolledBy: "u-1",
      enrolled: true,
    });

    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [COMMUNITY_MULTI.id],
        userId: "u-2",
        brand: "redbull",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).resolves.toBeUndefined();

    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [COMMUNITY_MULTI.id],
        userId: "u-3",
        brand: "monster",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).rejects.toThrowError(UnauthorizedError);
  });

  it("rejects out-of-window timestamps and Off-Brand Check-Ins on monster_only Challenges", async () => {
    const { clubs, challenges } = await makeFixture();

    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [CLUB_CHALLENGE.id],
        userId: "u-1",
        brand: "monster",
        consumedAt: "2026-11-26T00:00:00.000Z",
      }),
    ).rejects.toThrowError(ValidationError);

    await expect(
      assertEligibleChallenges({
        challenges,
        clubs,
        challengeIds: [CLUB_CHALLENGE.id],
        userId: "u-1",
        brand: "redbull",
        consumedAt: "2026-11-18T12:00:00.000Z",
      }),
    ).rejects.toThrowError(ValidationError);
  });
});

describe("fanOutGroupShares", () => {
  it("projects one Check-In to Club and Challenge GroupShare rows without duplication", async () => {
    const { clubs } = await makeFixture();
    const shares = await fanOutGroupShares({
      clubs,
      checkInId: "ci-1",
      clubIds: [CLUB_ALPHA.id],
      challengeIds: [CLUB_CHALLENGE.id, COMMUNITY_MULTI.id],
      userId: "u-1",
    });

    expect(shares).toHaveLength(3);
    expect(clubs.shares).toEqual([
      { checkInId: "ci-1", targetType: "club", targetId: CLUB_ALPHA.id },
      { checkInId: "ci-1", targetType: "challenge", targetId: CLUB_CHALLENGE.id },
      { checkInId: "ci-1", targetType: "challenge", targetId: COMMUNITY_MULTI.id },
    ]);
  });
});
