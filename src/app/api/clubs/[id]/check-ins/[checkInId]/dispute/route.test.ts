import { describe, expect, it } from "vitest";
import { CatalogService } from "@/application/catalog-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { ClubTimelineService } from "@/application/club-timeline-service";
import { FakeClubRepository } from "@/application/test-club-fake";
import { FakeClubTimelineRepository } from "@/application/test-club-timeline-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import { DisputeMutationSuccessSchema } from "@/infrastructure/club-timeline-api-schemas";
import { handleOpenDispute, handlePatchDispute } from "./handlers";

const NOW = "2026-11-18T21:00:00.000Z";
const MEMBER_B = {
  id: "bbbbbbbb-1111-2222-3333-444455556666",
  email: "b@example.com",
  suggestedName: "Bia",
  avatarUrl: null,
} as const;
const MEMBER_C = {
  id: "cccccccc-1111-2222-3333-444455556666",
  email: "c@example.com",
  suggestedName: "Carlos",
  avatarUrl: null,
} as const;
const OUTSIDER = {
  id: "dddddddd-1111-2222-3333-444455556666",
  email: "d@example.com",
  suggestedName: "Outsider",
  avatarUrl: null,
} as const;

async function makeDisputeRouteHarness() {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, catalog });
  const timelineRepo = new FakeClubTimelineRepository(clubs);
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const makeActor = (user: typeof SAMPLE_AUTH_USER | typeof MEMBER_B | null) => {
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
      timelineService: new ClubTimelineService({
        auth,
        clubs,
        catalog,
        timeline: timelineRepo,
        clock,
        ids,
      }),
    };
  };
  const admin = makeActor(SAMPLE_AUTH_USER);
  await admin.catalogService.seedCanonicalCatalog();
  return {
    admin,
    memberB: makeActor(MEMBER_B),
    memberC: makeActor(MEMBER_C),
    outsider: makeActor(OUTSIDER),
    anon: makeActor(null),
  };
}

function jsonReq(method: "POST" | "PATCH", body: unknown): Request {
  return new Request("https://app.test", { method, body: JSON.stringify(body) });
}

function rawReq(method: "POST" | "PATCH", body: string): Request {
  return new Request("https://app.test", { method, body });
}

describe("Check-In Dispute HTTP route handlers", () => {
  it("handles 503/401/400/404 guards and supports open, quorum vote void, admin clear, and instant void", async () => {
    expect(
      (await handleOpenDispute(jsonReq("POST", {}), { clubId: "c1", checkInId: "ci1" }, null))
        .status,
    ).toBe(503);
    expect(
      (await handlePatchDispute(jsonReq("PATCH", {}), { clubId: "c1", checkInId: "ci1" }, null))
        .status,
    ).toBe(503);

    const { admin, memberB, memberC, outsider, anon } = await makeDisputeRouteHarness();
    const club = await admin.clubService.createClub({ name: "Dispute Club" });
    const otherClub = await memberC.clubService.createClub({ name: "Second Club" });
    await memberB.clubService.joinClubByCode({ code: club.inviteCode });
    await memberC.clubService.joinClubByCode({ code: club.inviteCode });
    await memberB.clubService.joinClubByCode({ code: otherClub.inviteCode });

    const ci = await memberB.checkInService.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "Legit or shelf?",
      consumedAt: NOW,
      photoDataUrl: "data:image/jpeg;base64,AQIDBAU=",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [club.id, otherClub.id],
    });
    const ciSecond = await memberB.checkInService.createCheckIn({
      flavorId: "mango-loco",
      brand: "monster",
      volumeMl: 473,
      rating: 4,
      priceCents: null,
      caption: "Second can",
      consumedAt: NOW,
      photoDataUrl: "data:image/jpeg;base64,MTExMTExMTExMTExMTExMQ==",
      photoPhash: "1111111111111111",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [club.id],
    });
    const params = { clubId: club.id, checkInId: ci.checkIn.id };

    expect(
      (await handleOpenDispute(rawReq("POST", "{bad"), params, admin.timelineService)).status,
    ).toBe(400);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Wrong Flavor" }),
          params,
          anon.timelineService,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Wrong Flavor" }),
          params,
          outsider.timelineService,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Wrong Flavor" }),
          params,
          memberB.timelineService,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Freeform bad" }),
          params,
          admin.timelineService,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Wrong Flavor" }),
          { clubId: club.id, checkInId: "missing" },
          admin.timelineService,
        )
      ).status,
    ).toBe(404);

    const openedRes = await handleOpenDispute(
      jsonReq("POST", { reason: "Store Shelf / Didn't Drink" }),
      params,
      memberC.timelineService,
    );
    expect(openedRes.status).toBe(201);
    expect(DisputeMutationSuccessSchema.parse(await openedRes.json())).toMatchObject({
      dispute: { status: "open", voterIds: [MEMBER_C.id], votesNeeded: 2 },
      checkInStatus: "verified",
    });
    expect(
      (
        await handlePatchDispute(
          jsonReq("PATCH", { action: "vote" }),
          { clubId: otherClub.id, checkInId: ci.checkIn.id },
          memberC.timelineService,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await handlePatchDispute(
          jsonReq("PATCH", { action: "vote" }),
          params,
          memberC.timelineService,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handlePatchDispute(
          jsonReq("PATCH", { action: "resolve", outcome: "voided" }),
          params,
          memberC.timelineService,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handlePatchDispute(
          jsonReq("PATCH", { action: "resolve", outcome: "cleared", reason: "No" }),
          params,
          admin.timelineService,
        )
      ).status,
    ).toBe(400);

    const clearedRes = await handlePatchDispute(
      jsonReq("PATCH", { action: "resolve", outcome: "cleared" }),
      params,
      admin.timelineService,
    );
    expect(clearedRes.status).toBe(200);
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Reused Photo" }),
          params,
          memberC.timelineService,
        )
      ).status,
    ).toBe(400);

    const instantVoidRes = await handlePatchDispute(
      jsonReq("PATCH", { action: "resolve", outcome: "voided", reason: "Confirmed duplicate" }),
      params,
      admin.timelineService,
    );
    expect(instantVoidRes.status).toBe(200);
    expect(DisputeMutationSuccessSchema.parse(await instantVoidRes.json())).toMatchObject({
      dispute: { status: "voided" },
      checkInStatus: "voided",
    });

    const params2 = { clubId: club.id, checkInId: ciSecond.checkIn.id };
    expect(
      (
        await handleOpenDispute(
          jsonReq("POST", { reason: "Wrong Flavor" }),
          params2,
          memberC.timelineService,
        )
      ).status,
    ).toBe(201);
    const voteVoidRes = await handlePatchDispute(
      jsonReq("PATCH", { action: "vote" }),
      params2,
      admin.timelineService,
    );
    expect(voteVoidRes.status).toBe(200);
    expect(DisputeMutationSuccessSchema.parse(await voteVoidRes.json())).toMatchObject({
      dispute: { status: "voided", voterIds: [MEMBER_C.id, SAMPLE_AUTH_USER.id] },
      checkInStatus: "voided",
    });
  });
});
