import { describe, expect, it } from "vitest";
import { CatalogService } from "@/application/catalog-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { FakeClubRepository } from "@/application/test-club-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import { ClubMutationSuccessSchema } from "@/infrastructure/club-api-schemas";
import { handleGetClubDetail, handleUpdateClubSettings } from "./[id]/handlers";
import { handleCreateClub, handleGetMyClubs } from "./handlers";
import { handleGetClubInvitePreview } from "./invite/[code]/handlers";
import { handleJoinClub } from "./join/handlers";

const NOW = "2026-11-18T21:00:00.000Z";
const FRIEND = {
  id: "bbbbbbbb-1111-2222-3333-444455556666",
  email: "pedro@example.com",
  suggestedName: "Pedro",
  avatarUrl: null,
} as const;

async function makeRouteHarness(authenticated = true) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const auth = new FakeAuthGateway(authenticated ? SAMPLE_AUTH_USER : null);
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
  const catalogService = new CatalogService({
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
  });
  if (authenticated) await catalogService.seedCanonicalCatalog();
  const service = new ClubService({ auth, clubs, catalog, clock, ids });
  const friendService = new ClubService({
    auth: new FakeAuthGateway(FRIEND),
    clubs,
    catalog,
    clock,
    ids,
  });
  const checkInService = new CheckInService({ auth, catalog, checkIns, clubs, clock, ids });
  return { service, friendService, checkInService, clubs };
}

describe("Clubs HTTP route handlers", () => {
  it("enforces 503, 401, 400, 201, and 200 on /api/clubs and /api/clubs/[id]", async () => {
    expect((await handleGetMyClubs(null)).status).toBe(503);
    expect(
      (
        await handleCreateClub(
          new Request("https://app.test/api/clubs", { method: "POST", body: "{}" }),
          null,
        )
      ).status,
    ).toBe(503);

    const unauth = await makeRouteHarness(false);
    expect((await handleGetMyClubs(unauth.service)).status).toBe(401);

    const { service, clubs } = await makeRouteHarness(true);
    const badJson = await handleCreateClub(
      new Request("https://app.test/api/clubs", { method: "POST", body: "{" }),
      service,
    );
    expect(badJson.status).toBe(400);

    const createdRes = await handleCreateClub(
      new Request("https://app.test/api/clubs", {
        method: "POST",
        body: JSON.stringify({ name: "Night Shift", photoMandatory: false }),
      }),
      service,
    );
    expect(createdRes.status).toBe(201);
    const { club } = ClubMutationSuccessSchema.parse(await createdRes.json());

    const detailRes = await handleGetClubDetail(
      new Request(`https://app.test/api/clubs/${club.id}?window=week`),
      club.id,
      service,
    );
    expect(detailRes.status).toBe(200);

    const patchRes = await handleUpdateClubSettings(
      new Request(`https://app.test/api/clubs/${club.id}`, {
        method: "PATCH",
        body: JSON.stringify({ tagline: "Updated tagline" }),
      }),
      club.id,
      service,
    );
    expect(patchRes.status).toBe(200);

    clubs.listByMember = async () => {
      throw new Error("db_secret=leak");
    };
    const errRes = await handleGetMyClubs(service);
    expect(errRes.status).toBe(500);
    expect(await errRes.text()).not.toContain("db_secret=leak");
  });

  it("handles public invite previews without PII leaks, joins via code, and sanitizes 500s", async () => {
    const { service, friendService, checkInService, clubs } = await makeRouteHarness(true);
    const created = await service.createClub({ name: "Pump Crew" });
    await checkInService.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "Private caption",
      consumedAt: NOW,
      photoDataUrl: "data:image/jpeg;base64,AQIDBAU=",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [created.id],
    });

    const missingPreview = await handleGetClubInvitePreview("NOPE-999", service);
    expect(missingPreview.status).toBe(404);

    const previewRes = await handleGetClubInvitePreview(created.inviteCode, service);
    expect(previewRes.status).toBe(200);
    const previewBody = await previewRes.text();
    expect(previewBody).not.toContain("Private caption");
    expect(previewBody).not.toContain("photoPath");
    expect(JSON.parse(previewBody)).toMatchObject({
      id: created.id,
      unlockedFlavorsCount: 1,
      memberCount: 1,
    });

    expect(
      (await handleJoinClub(new Request("https://app.test/api/clubs/join"), null)).status,
    ).toBe(503);
    const joinRes = await handleJoinClub(
      new Request("https://app.test/api/clubs/join", {
        method: "POST",
        body: JSON.stringify({ code: created.inviteCode }),
      }),
      friendService,
    );
    expect(joinRes.status).toBe(200);
    expect(ClubMutationSuccessSchema.parse(await joinRes.json())).toMatchObject({
      club: { memberIds: [SAMPLE_AUTH_USER.id, FRIEND.id] },
    });

    clubs.findInvitePreview = async () => {
      throw new Error("internal_token=secret");
    };
    const errRes = await handleGetClubInvitePreview(created.inviteCode, service);
    expect(errRes.status).toBe(500);
    expect(await errRes.text()).not.toContain("internal_token=secret");
  });

  it("returns 503, 401, 400, and 404 across [id] and join endpoints", async () => {
    expect((await handleGetClubDetail(new Request("https://app.test"), "c1", null)).status).toBe(
      503,
    );
    expect(
      (await handleUpdateClubSettings(new Request("https://app.test"), "c1", null)).status,
    ).toBe(503);

    const unauth = await makeRouteHarness(false);
    expect(
      (
        await handleGetClubDetail(
          new Request("https://app.test/api/clubs/c1"),
          "c1",
          unauth.service,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleUpdateClubSettings(
          new Request("https://app.test/api/clubs/c1", { method: "PATCH", body: "{}" }),
          "c1",
          unauth.service,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleJoinClub(
          new Request("https://app.test/api/clubs/join", {
            method: "POST",
            body: JSON.stringify({ code: "NIGHT-1" }),
          }),
          unauth.service,
        )
      ).status,
    ).toBe(401);

    const { service } = await makeRouteHarness(true);
    const created = await service.createClub({ name: "Edge Club" });
    expect(
      (
        await handleGetClubDetail(
          new Request(`https://app.test/api/clubs/${created.id}?window=invalid`),
          created.id,
          service,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleUpdateClubSettings(
          new Request(`https://app.test/api/clubs/${created.id}`, { method: "PATCH", body: "{" }),
          created.id,
          service,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleJoinClub(
          new Request("https://app.test/api/clubs/join", { method: "POST", body: "{}" }),
          service,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handleGetClubDetail(
          new Request("https://app.test/api/clubs/missing"),
          "missing",
          service,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await handleJoinClub(
          new Request("https://app.test/api/clubs/join", {
            method: "POST",
            body: JSON.stringify({ code: "NO-SUCH-CODE" }),
          }),
          service,
        )
      ).status,
    ).toBe(404);
  });
});
