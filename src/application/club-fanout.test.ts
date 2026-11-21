import { describe, expect, it } from "vitest";
import { buildShareOptions } from "@/domain/fanout";
import { CatalogService } from "./catalog-service";
import { CheckInService } from "./check-in-service";
import { ClubService } from "./club-service";
import { ValidationError } from "./errors";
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

  const makeActor = (user: typeof SAMPLE_AUTH_USER | typeof FRIEND_USER) => {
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
    };
  };

  const owner = makeActor(SAMPLE_AUTH_USER);
  await owner.catalogService.seedCanonicalCatalog();
  return { owner, friend: makeActor(FRIEND_USER), checkIns, clubs };
}

describe("ClubService windowed crowns & photoMandatory enforcement", () => {
  it("computes windowed Flavor Champion crowns separately from earlier all-time Check-Ins", async () => {
    const { owner, friend, checkIns, clubs } = await createClubHarness();
    const club = await owner.clubService.createClub({ name: "Window Crowns" });
    await friend.clubService.joinClubByCode({ code: club.inviteCode });

    const oldCheckInIds = ["ci-old-1", "ci-old-2"] as const;
    for (const [idx, id] of oldCheckInIds.entries()) {
      await checkIns.createCheckIn({
        id,
        memberId: SAMPLE_AUTH_USER.id,
        brand: "monster",
        flavorId: "ultra-zero",
        requestedFlavorName: null,
        volumeMl: 473,
        rating: 5,
        priceCents: null,
        caption: "Historic",
        photoPath: null,
        photoSha256: `${idx}`.repeat(64),
        photoPhash: `${idx}`.repeat(16),
        exifCapturedAt: null,
        consumedAt: "2026-10-15T12:00:00.000Z",
        postedAt: "2026-10-15T12:05:00.000Z",
        retroactive: false,
        unverified: false,
        offBrand: false,
        status: "verified",
      });
    }
    await clubs.createGroupShares(
      oldCheckInIds.map((checkInId) => ({ checkInId, targetType: "club", targetId: club.id })),
    );

    await friend.checkInService.createCheckIn(
      makeCheckInInput({
        flavorId: "ultra-zero",
        consumedAt: "2026-11-18T15:00:00.000Z",
        photoDataUrl: PHOTOS[2],
        photoPhash: "8888888888888888",
        clubIds: [club.id],
      }),
    );

    const allDetail = await owner.clubService.getClubDetail(club.id, { window: "all" });
    expect(allDetail.flavorCounts[0]?.championMemberId).toBe(SAMPLE_AUTH_USER.id);
    expect(allDetail.leaderboard.find((m) => m.memberId === SAMPLE_AUTH_USER.id)?.crowns).toBe(1);
    expect(allDetail.leaderboard.find((m) => m.memberId === FRIEND_USER.id)?.crowns).toBe(0);

    const weekDetail = await owner.clubService.getClubDetail(club.id, { window: "week" });
    expect(weekDetail.flavorCounts[0]?.championMemberId).toBe(FRIEND_USER.id);
    expect(weekDetail.leaderboard.find((m) => m.memberId === FRIEND_USER.id)?.crowns).toBe(1);
    expect(weekDetail.leaderboard.find((m) => m.memberId === SAMPLE_AUTH_USER.id)?.crowns).toBe(0);
  });

  it("enforces photoMandatory rules in buildShareOptions and CheckInService", async () => {
    const { owner } = await createClubHarness();
    const mandatoryClub = await owner.clubService.createClub({
      name: "Strict Club",
      photoMandatory: true,
    });
    const optionalClub = await owner.clubService.createClub({
      name: "Casual Club",
      photoMandatory: false,
    });

    const unverifiedOptions = buildShareOptions(
      { memberId: SAMPLE_AUTH_USER.id, brand: "monster", consumedAt: NOW, unverified: true },
      [mandatoryClub, optionalClub],
      [],
    );
    expect(unverifiedOptions[0]).toMatchObject({
      targetId: mandatoryClub.id,
      selected: false,
      blockedReason: "Verified can photo required",
    });
    expect(unverifiedOptions[1]).toMatchObject({
      targetId: optionalClub.id,
      selected: true,
      blockedReason: null,
    });

    await expect(
      owner.checkInService.createCheckIn(
        makeCheckInInput({
          visionDetectedCan: false,
          overrideUnverified: true,
          photoPhash: "aaaaaaaaaaaaaaaa",
          clubIds: [mandatoryClub.id],
        }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const allowed = await owner.checkInService.createCheckIn(
      makeCheckInInput({
        visionDetectedCan: false,
        overrideUnverified: true,
        photoPhash: "bbbbbbbbbbbbbbbb",
        clubIds: [optionalClub.id],
      }),
    );
    expect(allowed.shares).toEqual([
      { checkInId: allowed.checkIn.id, targetType: "club", targetId: optionalClub.id },
    ]);
  });
});
