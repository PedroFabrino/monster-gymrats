import { describe, expect, it } from "vitest";
import { AnalyticsService } from "@/application/analytics-service";
import { ChallengeService } from "@/application/challenge-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { ClubTimelineService } from "@/application/club-timeline-service";
import { UnauthorizedError, ValidationError } from "@/application/errors";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import { FakeClubTimelineRepository } from "@/application/test-club-timeline-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FakePhotoStorageGateway,
  SequentialIds,
} from "@/application/test-fakes";
import type { AuthUser } from "@/domain/auth";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";

const NOW = "2026-11-18T18:00:00.000Z";
const DATES = { startsAt: "2026-11-01T00:00:00.000Z", endsAt: "2026-11-30T23:59:59.000Z" };

function makeUser(n: number, name = `Member ${n}`): AuthUser {
  const hex = n.toString(16).padStart(4, "0");
  return {
    id: `aaaaaaaa-1111-2222-3333-${hex.repeat(3)}`,
    email: `m${n}@test.dev`,
    suggestedName: name,
    avatarUrl: null,
  };
}

async function createModerationWorld(memberCount: number) {
  const profiles = new FakeMemberProfileRepository();
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  const timelineRepo = new FakeClubTimelineRepository(clubs);
  let now = NOW;
  const clock = { nowIso: () => now };
  const ids = new SequentialIds();
  const photoStorage = new FakePhotoStorageGateway();
  const users = Array.from({ length: memberCount }, (_, idx) => makeUser(idx + 1, `M${idx + 1}`));
  if (users[0] !== undefined) challenges.platformAdminIds.add(users[0].id);

  for (const [idx, u] of users.entries()) {
    await profiles.upsert({
      id: u.id,
      displayName: u.suggestedName ?? `M${idx + 1}`,
      handle: `member_${idx + 1}`,
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    });
  }

  const asUser = (user: AuthUser) => {
    const auth = new FakeAuthGateway(user);
    return {
      clubs: new ClubService({ auth, clubs, catalog, clock, ids }),
      challenges: new ChallengeService({ auth, challenges, clubs, catalog, clock, ids }),
      checkIns: new CheckInService({
        auth,
        catalog,
        checkIns,
        clubs,
        challenges,
        photoStorage,
        clock,
        ids,
      }),
      timeline: new ClubTimelineService({
        auth,
        clubs,
        catalog,
        timeline: timelineRepo,
        photoStorage,
        clock,
        ids,
      }),
      analytics: new AnalyticsService({ auth, profiles, catalog, checkIns, clock }),
    };
  };

  return {
    users,
    userAt: (idx: number): AuthUser => {
      const user = users[idx];
      if (user === undefined) throw new Error(`Missing test user ${idx}`);
      return user;
    },
    asUser,
    setNow: (iso: string) => {
      now = iso;
    },
  };
}

function monsterCheckIn(input: {
  readonly flavorId: string;
  readonly pHash: string;
  readonly clubIds: readonly string[];
  readonly challengeIds: readonly string[];
  readonly consumedAt?: string;
}) {
  return {
    flavorId: input.flavorId,
    brand: "monster" as const,
    volumeMl: 473 as const,
    rating: 5,
    priceCents: 299,
    caption: "Can proof",
    consumedAt: input.consumedAt ?? NOW,
    photoDataUrl: `data:image/jpeg;base64,${Buffer.from(input.pHash).toString("base64")}`,
    photoPhash: input.pHash,
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    clubIds: input.clubIds,
    challengeIds: input.challengeIds,
  };
}

describe("Dispute moderation & cascading recalculation", () => {
  it("clears with admin verification, keeps duplicate Dex unlocks when valid cans remain, and voids across Club, Challenges, Streak, Dex, and Global", async () => {
    const world5 = await createModerationWorld(5);
    const admin = world5.asUser(world5.userAt(0));
    const poster = world5.asUser(world5.userAt(1));
    const voterA = world5.asUser(world5.userAt(2));
    const voterB = world5.asUser(world5.userAt(3));
    const smallClub = await admin.clubs.createClub({ name: "Five Crew" });
    const siblingClub = await admin.clubs.createClub({ name: "Side Crew" });
    for (const u of world5.users.slice(1)) {
      await world5.asUser(u).clubs.joinClubByCode({ code: smallClub.inviteCode });
      await world5.asUser(u).clubs.joinClubByCode({ code: siblingClub.inviteCode });
    }
    const clubChallenge = await admin.challenges.createChallenge({
      name: "Hunter Sprint",
      scope: "club",
      clubId: smallClub.id,
      brandRule: "monster_only",
      scoring: "flavor_hunter",
      dailyPointCap: 1,
      ...DATES,
    });
    const communityChallenge = await admin.challenges.createChallenge({
      name: "Community Dex",
      scope: "community",
      clubId: null,
      brandRule: "monster_only",
      scoring: "flavor_dex",
      dailyPointCap: 1,
      ...DATES,
    });
    for (const c of [clubChallenge, communityChallenge]) {
      await poster.challenges.enrollInChallenge(c.id, { enrolled: true });
    }
    await admin.challenges.enrollInChallenge(communityChallenge.id, {
      clubId: smallClub.id,
      enrolled: true,
    });

    world5.setNow("2026-11-16T18:00:00.000Z");
    const ciUltra1 = await poster.checkIns.createCheckIn(
      monsterCheckIn({
        flavorId: "ultra-zero",
        pHash: "1111111111111111",
        consumedAt: "2026-11-16T18:00:00.000Z",
        clubIds: [smallClub.id, siblingClub.id],
        challengeIds: [clubChallenge.id, communityChallenge.id],
      }),
    );
    world5.setNow("2026-11-17T18:00:00.000Z");
    const ciUltra2 = await poster.checkIns.createCheckIn(
      monsterCheckIn({
        flavorId: "ultra-zero",
        pHash: "4444444444444444",
        consumedAt: "2026-11-17T18:00:00.000Z",
        clubIds: [smallClub.id],
        challengeIds: [clubChallenge.id, communityChallenge.id],
      }),
    );
    world5.setNow(NOW);
    const ciMango = await poster.checkIns.createCheckIn(
      monsterCheckIn({
        flavorId: "mango-loco",
        pHash: "2222222222222222",
        consumedAt: NOW,
        clubIds: [smallClub.id],
        challengeIds: [clubChallenge.id, communityChallenge.id],
      }),
    );

    const opened1 = await voterA.timeline.openDispute(smallClub.id, ciUltra1.checkIn.id, {
      reason: "Store Shelf / Didn't Drink",
    });
    expect(opened1.dispute.votesNeeded).toBe(2);
    await poster.timeline.addComment(smallClub.id, ciUltra1.checkIn.id, { body: "Receipt proof" });
    await expect(
      voterA.timeline.resolveDispute(smallClub.id, ciUltra1.checkIn.id, { outcome: "cleared" }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(
      (
        await admin.timeline.resolveDispute(smallClub.id, ciUltra1.checkIn.id, {
          outcome: "cleared",
        })
      ).dispute.status,
    ).toBe("cleared");
    await expect(
      voterB.timeline.openDispute(smallClub.id, ciUltra1.checkIn.id, { reason: "Reused Photo" }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(
      (
        await voterB.timeline.openDispute(siblingClub.id, ciUltra1.checkIn.id, {
          reason: "Reused Photo",
        })
      ).dispute.status,
    ).toBe("open");

    await voterA.timeline.openDispute(smallClub.id, ciMango.checkIn.id, { reason: "Reused Photo" });
    const upheld = await voterB.timeline.voteDispute(smallClub.id, ciMango.checkIn.id);
    expect(upheld.checkInStatus).toBe("voided");

    await admin.timeline.resolveDispute(smallClub.id, ciUltra2.checkIn.id, {
      outcome: "voided",
      reason: "Second ultra fake",
    });

    const afterClub = await admin.clubs.getClubDetail(smallClub.id, { window: "all" });
    expect(afterClub.dexProgress.unlocked).toBe(1);
    expect(afterClub.flavorCounts.map((f) => f.flavorId)).toEqual(["ultra-zero"]);
    expect(
      (await admin.challenges.getChallengeDetail(clubChallenge.id)).individualStandings.find(
        (s) => s.memberId === world5.userAt(1).id,
      ),
    ).toMatchObject({ cans: 1, points: 3, unlockedFlavors: 1 });
    expect(
      (await admin.challenges.getChallengeDetail(communityChallenge.id)).clubTotalStandings.find(
        (c) => c.clubId === smallClub.id,
      ),
    ).toMatchObject({ totalCans: 1, totalPoints: 1, averagePoints: 0.2 });

    const personal = await poster.analytics.getPersonalAnalytics({
      window: "all",
      offBrand: false,
    });
    expect(personal.streak).toEqual({ current: 0, longest: 1 });
    expect(personal.dexProgress.unlocked).toBe(1);
    expect(
      (await admin.analytics.getGlobalFlavorCounts({ window: "all", offBrand: false })).totalCans,
    ).toBe(1);
  });

  it("verifies 10-member (3 votes) and 11-member (4 votes) quorum boundaries and 48h window expiry", async () => {
    const world10 = await createModerationWorld(10);
    const club10 = await world10.asUser(world10.userAt(0)).clubs.createClub({ name: "Ten Crew" });
    for (const u of world10.users.slice(1)) {
      await world10.asUser(u).clubs.joinClubByCode({ code: club10.inviteCode });
    }
    const ci10 = await world10.asUser(world10.userAt(1)).checkIns.createCheckIn(
      monsterCheckIn({
        flavorId: "ultra-zero",
        pHash: "5555555555555555",
        clubIds: [club10.id],
        challengeIds: [],
      }),
    );
    const v1 = await world10
      .asUser(world10.userAt(2))
      .timeline.openDispute(club10.id, ci10.checkIn.id, { reason: "Wrong Flavor" });
    expect(v1.dispute.votesNeeded).toBe(3);
    const v2 = await world10
      .asUser(world10.userAt(3))
      .timeline.voteDispute(club10.id, ci10.checkIn.id);
    expect(v2.dispute.status).toBe("open");
    const v3 = await world10
      .asUser(world10.userAt(4))
      .timeline.voteDispute(club10.id, ci10.checkIn.id);
    expect(v3.dispute.status).toBe("voided");
    expect(v3.checkInStatus).toBe("voided");

    const world11 = await createModerationWorld(11);
    const club11 = await world11
      .asUser(world11.userAt(0))
      .clubs.createClub({ name: "Eleven Crew" });
    for (const u of world11.users.slice(1)) {
      await world11.asUser(u).clubs.joinClubByCode({ code: club11.inviteCode });
    }
    const ci11 = await world11.asUser(world11.userAt(1)).checkIns.createCheckIn(
      monsterCheckIn({
        flavorId: "ultra-zero",
        pHash: "6666666666666666",
        clubIds: [club11.id],
        challengeIds: [],
      }),
    );
    const d11 = await world11
      .asUser(world11.userAt(2))
      .timeline.openDispute(club11.id, ci11.checkIn.id, { reason: "Not a Monster" });
    expect(d11.dispute.votesNeeded).toBe(4);
    world11.setNow("2026-11-20T18:00:01.000Z");
    await expect(
      world11.asUser(world11.userAt(3)).timeline.voteDispute(club11.id, ci11.checkIn.id),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
