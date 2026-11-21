import { describe, expect, it } from "vitest";
import { AnalyticsService } from "./analytics-service";
import { CatalogService } from "./catalog-service";
import { CheckInService } from "./check-in-service";
import { ClubService } from "./club-service";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import { FakeClubRepository } from "./test-club-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "./test-fakes";

const NOW = "2026-11-18T21:00:00.000Z";
const FRIEND_USER = {
  id: "bbbbbbbb-1111-2222-3333-444455556666",
  email: "pedro@example.com",
  suggestedName: "Pedro",
  avatarUrl: null,
} as const;
const PHOTOS = [
  "data:image/jpeg;base64,AQIDBAU=",
  "data:image/jpeg;base64,BwgJCgs=",
  "data:image/jpeg;base64,DA0ODxA=",
  "data:image/jpeg;base64,ERITFBU=",
] as const;

function makeCheckInInput(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    flavorId: "ultra-zero",
    brand: "monster",
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "Check-in",
    consumedAt: NOW,
    photoDataUrl: PHOTOS[0],
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    ...overrides,
  };
}

async function createClubHarness() {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  await profiles.upsert({
    id: SAMPLE_AUTH_USER.id,
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  });
  await profiles.upsert({
    id: FRIEND_USER.id,
    displayName: "Pedro",
    handle: "pedro",
    avatarColor: "#00D4FF",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "mango-loco",
  });

  const makeActor = (user: typeof SAMPLE_AUTH_USER | typeof FRIEND_USER | null) => {
    const auth = new FakeAuthGateway(user);
    return {
      catalogService: new CatalogService({
        auth,
        catalog,
        checkIns,
        vision: new FakeVisionGateway({
          isBeverageCan: true,
          isMonsterCan: true,
          detectedBrandSlug: "monster",
          flavorGuess: "Ultra Zero",
          topMatches: [],
          reason: "seed",
        }),
        clock,
        ids,
      }),
      clubService: new ClubService({ auth, clubs, catalog, clock, ids }),
      checkInService: new CheckInService({ auth, catalog, checkIns, clubs, clock, ids }),
      analyticsService: new AnalyticsService({ auth, profiles, catalog, checkIns, clock }),
    };
  };

  const owner = makeActor(SAMPLE_AUTH_USER);
  await owner.catalogService.seedCanonicalCatalog();
  return {
    owner,
    friend: makeActor(FRIEND_USER),
    anon: makeActor(null),
    clubsRepo: clubs,
  };
}

describe("ClubService & 3-Club Group-Share Fan-Out", () => {
  it("creates Clubs, updates settings, generates invite previews, and auto-joins invited members", async () => {
    const { owner, friend, anon } = await createClubHarness();

    const created = await owner.clubService.createClub({
      name: "Night Shift",
      tagline: "Zero sugar only",
      photoMandatory: true,
    });
    expect(created).toMatchObject({
      name: "Night Shift",
      photoMandatory: true,
      memberIds: [SAMPLE_AUTH_USER.id],
      adminIds: [SAMPLE_AUTH_USER.id],
    });

    const preview = await anon.clubService.getInvitePreview(created.inviteCode.toLowerCase());
    expect(preview).toMatchObject({
      id: created.id,
      name: "Night Shift",
      memberCount: 1,
      photoMandatory: true,
      owner: { displayName: "Rafa" },
    });

    const joined = await friend.clubService.joinClubByCode({ code: created.inviteCode });
    expect(joined.memberIds).toEqual([SAMPLE_AUTH_USER.id, FRIEND_USER.id]);
    expect(await friend.clubService.listMyClubs()).toHaveLength(1);

    const updated = await owner.clubService.updateClubSettings(created.id, {
      name: "Night Shift Pro",
      photoMandatory: false,
      regenerateInviteCode: true,
    });
    expect(updated.name).toBe("Night Shift Pro");
    expect(updated.photoMandatory).toBe(false);
    expect(updated.inviteCode).not.toBe(created.inviteCode);
  });

  it("fans one Check-In to 3 Clubs (+1 each) while incrementing Personal and Global by exactly +1", async () => {
    const { owner } = await createClubHarness();
    const c1 = await owner.clubService.createClub({ name: "Club Alpha" });
    const c2 = await owner.clubService.createClub({ name: "Club Beta" });
    const c3 = await owner.clubService.createClub({ name: "Club Gamma" });

    const outcome = await owner.checkInService.createCheckIn(
      makeCheckInInput({ clubIds: [c1.id, c2.id, c3.id, c1.id] }),
    );
    expect(outcome.shares).toHaveLength(3);

    const clubDetails = await Promise.all([
      owner.clubService.getClubDetail(c1.id, { window: "all" }),
      owner.clubService.getClubDetail(c2.id, { window: "all" }),
      owner.clubService.getClubDetail(c3.id, { window: "all" }),
    ]);
    for (const detail of clubDetails) {
      expect(detail.flavorCounts).toEqual([
        {
          flavorId: "ultra-zero",
          count: 1,
          rank: 1,
          championMemberId: SAMPLE_AUTH_USER.id,
          championCount: 1,
        },
      ]);
      expect(detail.leaderboard[0]?.count).toBe(1);
      expect(detail.dexItems[0]?.firstDiscovererId).toBe(SAMPLE_AUTH_USER.id);
    }

    const personal = await owner.analyticsService.getPersonalAnalytics({
      window: "all",
      offBrand: false,
    });
    const globalCounts = await owner.analyticsService.getGlobalFlavorCounts({
      window: "all",
      offBrand: false,
    });
    expect(personal.summary.cans).toBe(1);
    expect(personal.flavorCounts).toEqual([{ flavorId: "ultra-zero", count: 1, rank: 1 }]);
    expect(globalCounts.totalCans).toBe(1);
    expect(globalCounts.items).toEqual([{ flavorId: "ultra-zero", count: 1, rank: 1 }]);
  });

  it("attributes cooperative Club Dex first-discoverer and Flavor Champion crowns across time windows", async () => {
    const { owner, friend } = await createClubHarness();
    const club = await owner.clubService.createClub({ name: "Dex Squad" });
    await friend.clubService.joinClubByCode({ code: club.inviteCode });

    await owner.checkInService.createCheckIn(
      makeCheckInInput({
        flavorId: "mango-loco",
        consumedAt: "2026-11-18T10:00:00.000Z",
        photoPhash: "1111111111111111",
        clubIds: [club.id],
      }),
    );
    await friend.checkInService.createCheckIn(
      makeCheckInInput({
        flavorId: "mango-loco",
        consumedAt: "2026-11-18T14:00:00.000Z",
        photoDataUrl: PHOTOS[1],
        photoPhash: "2222222222222222",
        clubIds: [club.id],
      }),
    );
    await friend.checkInService.createCheckIn(
      makeCheckInInput({
        flavorId: "mango-loco",
        consumedAt: "2026-11-18T18:00:00.000Z",
        photoDataUrl: PHOTOS[2],
        photoPhash: "3333333333333333",
        clubIds: [club.id],
      }),
    );
    await friend.checkInService.createCheckIn(
      makeCheckInInput({
        flavorId: "redbull-original",
        brand: "redbull",
        volumeMl: 355,
        consumedAt: "2026-11-18T19:00:00.000Z",
        photoDataUrl: PHOTOS[3],
        photoPhash: "4444444444444444",
        clubIds: [club.id],
      }),
    );

    const detail = await owner.clubService.getClubDetail(club.id, { window: "week" });
    expect(detail.dexItems).toHaveLength(1);
    expect(detail.dexItems[0]).toMatchObject({
      flavorId: "mango-loco",
      count: 3,
      firstDiscovererId: SAMPLE_AUTH_USER.id,
      championId: FRIEND_USER.id,
      championCount: 2,
    });
    expect(detail.leaderboard[0]).toMatchObject({
      memberId: FRIEND_USER.id,
      count: 3,
      crowns: 1,
      crownedFlavorIds: ["mango-loco"],
    });
    expect(detail.flavorCounts[0]).toMatchObject({
      flavorId: "mango-loco",
      championMemberId: FRIEND_USER.id,
    });
    expect(detail.offBrandFlavorCounts[0]?.flavorId).toBe("redbull-original");
  });

  it("enforces auth, admin role, membership, validation, and not-found guards", async () => {
    const { owner, friend, anon } = await createClubHarness();
    await expect(anon.clubService.listMyClubs()).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(anon.clubService.createClub({ name: "Secret" })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(owner.clubService.createClub({ name: "No" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(anon.clubService.getInvitePreview("NOPE-999")).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const club = await owner.clubService.createClub({ name: "Private Crew" });
    await expect(friend.clubService.getClubDetail(club.id)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(
      friend.checkInService.createCheckIn(
        makeCheckInInput({ photoPhash: "5555555555555555", clubIds: [club.id] }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    await friend.clubService.joinClubByCode({ code: club.inviteCode });
    await expect(
      friend.clubService.updateClubSettings(club.id, { photoMandatory: false }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      owner.clubService.getClubDetail(club.id, { window: "bad" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
