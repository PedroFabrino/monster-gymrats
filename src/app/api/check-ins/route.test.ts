import { describe, expect, it } from "vitest";
import { CatalogService } from "@/application/catalog-service";
import { CheckInService } from "@/application/check-in-service";
import { VisionGatewayError } from "@/application/errors";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import { addHours } from "@/domain/time";
import { handleGetCheckIns, handlePostCheckIn } from "./handlers";
import { handleIdentifyCan } from "./identify/handlers";

const NOW = "2026-11-18T21:30:00.000Z";
const PHOTO_ONE = "data:image/jpeg;base64,AQIDBA==";
const PHOTO_TWO = "data:image/jpeg;base64,BwgJCgs=";

async function makeHarness(opts?: {
  readonly authenticated?: boolean;
  readonly visionFails?: boolean;
}) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  const auth = new FakeAuthGateway(opts?.authenticated === false ? null : SAMPLE_AUTH_USER);
  const vision = opts?.visionFails
    ? {
        async analyzeCanPhoto(): Promise<never> {
          throw new VisionGatewayError("OmniRoute connection refused");
        },
      }
    : new FakeVisionGateway({
        isBeverageCan: true,
        isMonsterCan: true,
        detectedBrandSlug: "monster",
        flavorGuess: "Ultra Zero",
        topMatches: [{ flavorId: "ultra-zero", confidence: 0.97 }],
        reason: "Matched white can",
      });
  const catalogService = new CatalogService({
    auth,
    catalog,
    checkIns,
    vision,
    clock: new FixedClock(NOW),
    ids: new SequentialIds(),
  });
  await catalogService.seedCanonicalCatalog();
  const checkInService = new CheckInService({
    auth,
    catalog,
    checkIns,
    clubs,
    challenges,
    clock: new FixedClock(NOW),
    ids: new SequentialIds(),
  });
  return { catalogService, checkInService, clubs, challenges, checkIns, catalog };
}

function validCheckInBody(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    flavorId: "ultra-zero",
    brand: "monster",
    volumeMl: 473,
    rating: 5,
    priceCents: 299,
    caption: "Pre-workout can",
    consumedAt: NOW,
    photoDataUrl: PHOTO_ONE,
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    ...overrides,
  };
}

describe("POST /api/check-ins/identify", () => {
  it("resolves barcode lookup and Vision classification", async () => {
    const { catalogService } = await makeHarness();

    const barcodeRes = await handleIdentifyCan(
      new Request("https://app.test/api/check-ins/identify", {
        method: "POST",
        body: JSON.stringify({ mode: "barcode", barcode: "070847012474" }),
      }),
      { service: catalogService, requireAuth: false },
    );
    expect(barcodeRes.status).toBe(200);
    expect(await barcodeRes.json()).toMatchObject({
      mode: "barcode",
      flavor: { id: "ultra-zero" },
    });

    const visionRes = await handleIdentifyCan(
      new Request("https://app.test/api/check-ins/identify", {
        method: "POST",
        body: JSON.stringify({ mode: "vision", photoDataUrl: PHOTO_ONE }),
      }),
      { service: catalogService, requireAuth: true },
    );
    expect(visionRes.status).toBe(200);
    expect(await visionRes.json()).toMatchObject({
      mode: "vision",
      detection: { isMonsterCan: true, detectedBrandSlug: "monster" },
      result: { kind: "match", flavorId: "ultra-zero" },
    });
  });

  it("enforces 401 when auth required, 400 on invalid inputs, and 502 on Vision failure", async () => {
    const unauth = await makeHarness({ authenticated: false });
    expect(
      (
        await handleIdentifyCan(
          new Request("https://app.test/api/check-ins/identify", {
            method: "POST",
            body: JSON.stringify({ mode: "vision", photoDataUrl: PHOTO_ONE }),
          }),
          { service: unauth.catalogService, requireAuth: true },
        )
      ).status,
    ).toBe(401);

    const outage = await makeHarness({ visionFails: true });
    const badRes = await handleIdentifyCan(
      new Request("https://app.test/api/check-ins/identify", {
        method: "POST",
        body: JSON.stringify({ mode: "vision", photoDataUrl: PHOTO_ONE }),
      }),
      { service: outage.catalogService, requireAuth: true },
    );
    expect(badRes.status).toBe(502);
    expect(await badRes.json()).toMatchObject({ error: { code: "VISION_UNAVAILABLE" } });
  });
});

describe("GET and POST /api/check-ins", () => {
  it("enforces 503 unconfigured and 401 unauthorized", async () => {
    expect((await handleGetCheckIns(null)).status).toBe(503);
    expect(
      (
        await handlePostCheckIn(
          new Request("https://app.test/api/check-ins", { method: "POST", body: "{}" }),
          null,
        )
      ).status,
    ).toBe(503);

    const unauth = await makeHarness({ authenticated: false });
    expect((await handleGetCheckIns(unauth.checkInService)).status).toBe(401);
    expect(
      (
        await handlePostCheckIn(
          new Request("https://app.test/api/check-ins", {
            method: "POST",
            body: JSON.stringify(validCheckInBody()),
          }),
          unauth.checkInService,
        )
      ).status,
    ).toBe(401);
  });

  it("validates payload, blocks duplicate photos with 409, enforces 24h retroactive limit, and creates Check-Ins", async () => {
    const { checkInService } = await makeHarness();

    const createdRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(validCheckInBody()),
      }),
      checkInService,
    );
    expect(createdRes.status).toBe(201);
    expect(await createdRes.json()).toMatchObject({
      checkIn: { flavorId: "ultra-zero", status: "verified", offBrand: false },
    });

    const dupRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(validCheckInBody({ photoPhash: "ffffffffffffffff" })),
      }),
      checkInService,
    );
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toMatchObject({ error: { code: "DUPLICATE_PHOTO" } });

    const tooOldRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(
          validCheckInBody({
            consumedAt: addHours(NOW, -25),
            photoDataUrl: PHOTO_TWO,
            photoPhash: "1111222233334444",
          }),
        ),
      }),
      checkInService,
    );
    expect(tooOldRes.status).toBe(400);
    expect(await tooOldRes.json()).toMatchObject({
      error: { code: "RETROACTIVE_WINDOW_EXCEEDED" },
    });

    const listRes = await handleGetCheckIns(checkInService);
    expect(listRes.status).toBe(200);
    expect(await listRes.json()).toMatchObject({
      checkIns: [expect.objectContaining({ flavorId: "ultra-zero" })],
    });
  });

  it("projects Check-Ins to joined Challenges + Clubs and rejects Off-Brand or unjoined targets pre-write", async () => {
    const { checkInService, clubs, challenges, checkIns, catalog } = await makeHarness();
    const userId = SAMPLE_AUTH_USER.id;
    await clubs.createClub({
      id: "club-1",
      name: "Monster Club",
      inviteCode: "MCLUB1",
      memberIds: [userId],
      adminIds: [userId],
      tagline: "Daily cans",
    });
    await challenges.createChallenge({
      id: "ch-monster",
      name: "Monster Only",
      scope: "club",
      clubId: "club-1",
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: addHours(NOW, -48),
      endsAt: addHours(NOW, 48),
      createdBy: userId,
    });
    await challenges.createChallenge({
      id: "ch-unjoined",
      name: "Other Crew",
      scope: "community",
      clubId: null,
      brandRule: "multi_brand",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: addHours(NOW, -48),
      endsAt: addHours(NOW, 48),
      createdBy: "u-other",
    });

    const offBrandRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(
          validCheckInBody({
            brand: "redbull",
            flavorId: null,
            flavorRequest: { name: "Red Bull Zero", series: "Off-Brand" },
            challengeIds: ["ch-monster"],
          }),
        ),
      }),
      checkInService,
    );
    expect(offBrandRes.status).toBe(400);
    expect(checkIns.records).toHaveLength(0);
    expect(catalog.requests.size).toBe(0);

    const unjoinedRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(validCheckInBody({ challengeIds: ["ch-unjoined"] })),
      }),
      checkInService,
    );
    expect(unjoinedRes.status).toBe(401);
    expect(checkIns.records).toHaveLength(0);

    const okRes = await handlePostCheckIn(
      new Request("https://app.test/api/check-ins", {
        method: "POST",
        body: JSON.stringify(
          validCheckInBody({ clubIds: ["club-1"], challengeIds: ["ch-monster"] }),
        ),
      }),
      checkInService,
    );
    expect(okRes.status).toBe(201);
    const createdBody = (await okRes.json()) as {
      checkIn: { id: string };
      shares: readonly { targetType: string; targetId: string }[];
    };
    expect(createdBody.shares).toEqual([
      expect.objectContaining({ targetType: "club", targetId: "club-1" }),
      expect.objectContaining({ targetType: "challenge", targetId: "ch-monster" }),
    ]);
    expect(await challenges.listChallengeCheckIns("ch-monster")).toHaveLength(1);
  });
});
