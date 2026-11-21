import { describe, expect, it } from "vitest";
import { AnalyticsService } from "@/application/analytics-service";
import { ChallengeService } from "@/application/challenge-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { UnauthorizedError, ValidationError } from "@/application/errors";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FakePhotoStorageGateway,
  FixedClock,
  SequentialIds,
} from "@/application/test-fakes";
import type { AuthUser } from "@/domain/auth";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";

const NOW = "2026-11-18T18:00:00.000Z";
const DATES = { startsAt: "2026-11-01T00:00:00.000Z", endsAt: "2026-11-30T23:59:59.000Z" };
const RAFA: AuthUser = { id: "u-rafa", email: "r@t.dev", suggestedName: "Rafa", avatarUrl: null };
const PEDRO: AuthUser = {
  id: "u-pedro",
  email: "p@t.dev",
  suggestedName: "Pedro",
  avatarUrl: null,
};
const BIA: AuthUser = { id: "u-bia", email: "b@t.dev", suggestedName: "Bia", avatarUrl: null };

async function createWorld() {
  const profiles = new FakeMemberProfileRepository();
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  challenges.platformAdminIds.add(RAFA.id);

  for (const [u, handle] of [
    [RAFA, "rafa_u1"],
    [PEDRO, "pedro_u2"],
    [BIA, "bia_u3"],
  ] as const) {
    await profiles.upsert({
      id: u.id,
      displayName: u.suggestedName ?? "Member",
      handle,
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    });
  }

  const [clock, ids, photoStorage] = [
    new FixedClock(NOW),
    new SequentialIds(),
    new FakePhotoStorageGateway(),
  ];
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
      analytics: new AnalyticsService({ auth, profiles, catalog, checkIns, clock }),
    };
  };
  return { asUser };
}

function checkInPayload(input: {
  readonly flavorId: string;
  readonly brand: "monster" | "redbull";
  readonly pHash: string;
  readonly clubIds: readonly string[];
  readonly challengeIds: readonly string[];
  readonly consumedAt?: string;
}) {
  return {
    flavorId: input.flavorId,
    brand: input.brand,
    volumeMl: 473 as const,
    rating: 5,
    priceCents: null,
    caption: "Logged",
    consumedAt: input.consumedAt ?? NOW,
    photoDataUrl: `data:image/jpeg;base64,${Buffer.from(`photo-${input.pHash}`).toString("base64")}`,
    photoPhash: input.pHash,
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    clubIds: [...input.clubIds],
    challengeIds: [...input.challengeIds],
  };
}

describe("ChallengeService & CheckInService Challenge integration", () => {
  it("enforces admin permissions, private Club isolation, and Club vs Club Average standings", async () => {
    const { asUser } = await createWorld();
    const [rafa, pedro, bia] = [asUser(RAFA), asUser(PEDRO), asUser(BIA)];
    const bigClub = await rafa.clubs.createClub({ name: "Night Shift" });
    await pedro.clubs.joinClubByCode({ code: bigClub.inviteCode });
    const soloClub = await bia.clubs.createClub({ name: "Solo Club" });

    await expect(
      pedro.challenges.createChallenge({
        name: "Bad",
        scope: "club",
        clubId: bigClub.id,
        ...DATES,
      }),
    ).rejects.toThrow(UnauthorizedError);
    const clubChallenge = await rafa.challenges.createChallenge({
      name: "Night Shift Active",
      scope: "club",
      clubId: bigClub.id,
      scoring: "active_days",
      ...DATES,
    });
    await expect(bia.challenges.getChallengeDetail(clubChallenge.id)).rejects.toThrow(
      UnauthorizedError,
    );
    await expect(
      bia.challenges.createChallenge({ name: "Bad Global", scope: "community", ...DATES }),
    ).rejects.toThrow(UnauthorizedError);

    const community = await rafa.challenges.createChallenge({
      name: "Global Dex Cup",
      scope: "community",
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      ...DATES,
    });
    await expect(
      pedro.challenges.enrollInChallenge(community.id, { clubId: bigClub.id }),
    ).rejects.toThrow(UnauthorizedError);
    await rafa.challenges.enrollInChallenge(community.id, { clubId: bigClub.id });
    await bia.challenges.enrollInChallenge(community.id, { clubId: soloClub.id });
    await pedro.challenges.enrollInChallenge(clubChallenge.id, { enrolled: true });

    await rafa.checkIns.createCheckIn(
      checkInPayload({
        flavorId: "ultra-zero",
        brand: "monster",
        pHash: "1111111111111111",
        clubIds: [bigClub.id],
        challengeIds: [clubChallenge.id, community.id],
        consumedAt: "2026-11-18T10:00:00.000Z",
      }),
    );
    await bia.checkIns.createCheckIn(
      checkInPayload({
        flavorId: "ultra-rosa",
        brand: "monster",
        pHash: "2222222222222222",
        clubIds: [soloClub.id],
        challengeIds: [community.id],
        consumedAt: "2026-11-18T11:00:00.000Z",
      }),
    );
    await bia.checkIns.createCheckIn(
      checkInPayload({
        flavorId: "mango-loco",
        brand: "monster",
        pHash: "3333333333333333",
        clubIds: [soloClub.id],
        challengeIds: [community.id],
        consumedAt: "2026-11-17T20:00:00.000Z",
      }),
    );

    const view = await rafa.challenges.getChallengeDetail(community.id);
    expect(view.clubTotalStandings.map((c) => [c.clubId, c.totalPoints])).toEqual([
      [soloClub.id, 2],
      [bigClub.id, 1],
    ]);
    expect(view.clubAverageStandings.map((c) => [c.clubId, c.averagePoints])).toEqual([
      [soloClub.id, 2],
      [bigClub.id, 0.5],
    ]);
    expect(view.individualStandings.map((s) => [s.memberId, s.points])).toEqual([
      [BIA.id, 2],
      [RAFA.id, 1],
      [PEDRO.id, 0],
    ]);
  });

  it("blocks Off-Brand in monster_only Challenges while decoupling 1/day cap from Flavor Counts and Flavor Dex", async () => {
    const { asUser } = await createWorld();
    const rafa = asUser(RAFA);
    const club = await rafa.clubs.createClub({ name: "Capped Test Club" });
    const base = { scope: "club" as const, clubId: club.id, dailyPointCap: 1, ...DATES };

    const capped = await rafa.challenges.createChallenge({
      ...base,
      name: "Capped Vol",
      brandRule: "monster_only",
      scoring: "total_cans",
    });
    const dex = await rafa.challenges.createChallenge({
      ...base,
      name: "Pokedex Rush",
      brandRule: "monster_only",
      scoring: "flavor_dex",
    });
    const hunter = await rafa.challenges.createChallenge({
      ...base,
      name: "Flavor Hunter",
      brandRule: "monster_only",
      scoring: "flavor_hunter",
    });
    const multi = await rafa.challenges.createChallenge({
      ...base,
      name: "Any Brand",
      brandRule: "multi_brand",
      scoring: "total_cans",
    });

    await expect(
      rafa.checkIns.createCheckIn(
        checkInPayload({
          flavorId: "redbull-original",
          brand: "redbull",
          pHash: "4444444444444444",
          clubIds: [club.id],
          challengeIds: [capped.id],
        }),
      ),
    ).rejects.toThrow(ValidationError);

    const targets = [capped.id, dex.id, hunter.id];
    const monsterShots = [
      ["ultra-zero", "5555555555555555", "2026-11-18T08:00:00.000Z"],
      ["mango-loco", "6666666666666666", "2026-11-18T12:00:00.000Z"],
      ["ultra-paradise", "7777777777777777", "2026-11-18T16:00:00.000Z"],
    ] as const;
    for (const [flavorId, pHash, consumedAt] of monsterShots) {
      await rafa.checkIns.createCheckIn(
        checkInPayload({
          flavorId,
          brand: "monster",
          pHash,
          clubIds: [club.id],
          challengeIds: targets,
          consumedAt,
        }),
      );
    }
    await rafa.checkIns.createCheckIn(
      checkInPayload({
        flavorId: "redbull-original",
        brand: "redbull",
        pHash: "8888888888888888",
        clubIds: [club.id],
        challengeIds: [multi.id],
        consumedAt: "2026-11-18T17:00:00.000Z",
      }),
    );

    const cappedDetail = await rafa.challenges.getChallengeDetail(capped.id);
    expect(cappedDetail.individualStandings[0]).toMatchObject({
      points: 1,
      cans: 3,
      cappedOut: 2,
      unlockedFlavors: 3,
    });
    expect(cappedDetail.viewerCapNotice).toEqual({ cansToday: 3, pointsToday: 1 });
    expect(cappedDetail.unlockedFlavorIds).toEqual(["mango-loco", "ultra-paradise", "ultra-zero"]);
    expect((await rafa.challenges.getChallengeDetail(dex.id)).individualStandings[0]?.points).toBe(
      3,
    );
    expect(
      (await rafa.challenges.getChallengeDetail(hunter.id)).individualStandings[0]?.points,
    ).toBe(7);
    expect(
      (await rafa.challenges.getChallengeDetail(multi.id)).individualStandings[0]?.points,
    ).toBe(1);

    const clubDetail = await rafa.clubs.getClubDetail(club.id, { window: "all" });
    const personalStats = await rafa.analytics.getPersonalAnalytics({
      window: "all",
      offBrand: false,
    });
    const globalStats = await rafa.analytics.getGlobalFlavorCounts({
      window: "all",
      offBrand: false,
    });
    expect(clubDetail.dexProgress.unlocked).toBe(3);
    expect(personalStats.dexProgress.unlocked).toBe(3);
    expect(globalStats.items.find((f) => f.flavorId === "ultra-paradise")?.count).toBe(1);
  });
});
