import { describe, expect, it } from "vitest";
import { AnalyticsService } from "@/application/analytics-service";
import { CatalogService } from "@/application/catalog-service";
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
import { handleGetGlobalFlavorCounts } from "./global/handlers";
import { handleGetPersonalAnalytics } from "./personal/handlers";

const NOW_ISO = "2026-11-18T21:30:00.000Z";

async function makeHarness(authenticated = true) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const auth = new FakeAuthGateway(authenticated ? SAMPLE_AUTH_USER : null);
  const clock = new FixedClock(NOW_ISO);

  await profiles.upsert({
    id: SAMPLE_AUTH_USER.id,
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "America/Sao_Paulo",
    signatureFlavorId: "ultra-zero",
  });

  const seeder = new CatalogService({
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
    ids: new SequentialIds(),
  });
  await seeder.seedCanonicalCatalog();

  await checkIns.createCheckIn({
    id: "ci-route-1",
    memberId: SAMPLE_AUTH_USER.id,
    brand: "monster",
    flavorId: "ultra-zero",
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "Private gym check-in",
    photoPath: `${SAMPLE_AUTH_USER.id}/secret-photo.jpg`,
    photoSha256: "f".repeat(64),
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    consumedAt: "2026-11-18T20:00:00.000Z",
    postedAt: "2026-11-18T20:05:00.000Z",
    retroactive: false,
    unverified: false,
    offBrand: false,
    status: "verified",
  });

  const service = new AnalyticsService({ auth, profiles, catalog, checkIns, clock });
  return { service, checkIns };
}

describe("analytics HTTP route handlers", () => {
  it("enforces 503, 401, 400, 200, and sanitized 500 on GET /api/analytics/personal", async () => {
    expect(
      (
        await handleGetPersonalAnalytics(
          new Request("https://app.test/api/analytics/personal"),
          null,
        )
      ).status,
    ).toBe(503);

    const unauth = await makeHarness(false);
    expect(
      (
        await handleGetPersonalAnalytics(
          new Request("https://app.test/api/analytics/personal"),
          unauth.service,
        )
      ).status,
    ).toBe(401);

    const { service, checkIns } = await makeHarness(true);
    expect(
      (
        await handleGetPersonalAnalytics(
          new Request("https://app.test/api/analytics/personal?window=invalid"),
          service,
        )
      ).status,
    ).toBe(400);

    const okRes = await handleGetPersonalAnalytics(
      new Request("https://app.test/api/analytics/personal?window=week&offBrand=false"),
      service,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(await okRes.json()).toMatchObject({
      timezone: "America/Sao_Paulo",
      streak: { current: 1, longest: 1 },
      dexProgress: { unlocked: 1 },
      flavorCounts: [{ flavorId: "ultra-zero", count: 1, rank: 1 }],
    });

    const monthRes = await handleGetPersonalAnalytics(
      new Request("https://app.test/api/analytics/personal?window=all&month=2026-10"),
      service,
    );
    expect(monthRes.status).toBe(200);
    expect(await monthRes.json()).toMatchObject({ monthKey: "2026-10" });

    checkIns.listByMember = async () => {
      throw new Error("postgres secret=leaked");
    };
    const errRes = await handleGetPersonalAnalytics(
      new Request("https://app.test/api/analytics/personal"),
      service,
    );
    expect(errRes.status).toBe(500);
    const errText = await errRes.text();
    expect(errText).toContain("INTERNAL_ERROR");
    expect(errText).not.toContain("secret=leaked");
  });

  it("returns 200 privacy-safe global counts, 400 invalid, and sanitized 500 on GET /api/analytics/global", async () => {
    const { service, checkIns } = await makeHarness(false);

    expect(
      (
        await handleGetGlobalFlavorCounts(
          new Request("https://app.test/api/analytics/global?window=bad"),
          service,
        )
      ).status,
    ).toBe(400);

    const okRes = await handleGetGlobalFlavorCounts(
      new Request("https://app.test/api/analytics/global?window=all&offBrand=false"),
      service,
    );
    expect(okRes.status).toBe(200);
    const bodyText = await okRes.text();
    expect(JSON.parse(bodyText)).toEqual({
      window: "all",
      offBrand: false,
      totalCans: 1,
      items: [{ flavorId: "ultra-zero", count: 1, rank: 1 }],
    });
    expect(bodyText).not.toContain("secret-photo");
    expect(bodyText).not.toContain("photoPath");
    expect(bodyText).not.toContain(SAMPLE_AUTH_USER.id);

    checkIns.listGlobalFlavorCounts = async () => {
      throw new Error("db_password=hidden");
    };
    const errRes = await handleGetGlobalFlavorCounts(
      new Request("https://app.test/api/analytics/global"),
      service,
    );
    expect(errRes.status).toBe(500);
    const errText = await errRes.text();
    expect(errText).toContain("INTERNAL_ERROR");
    expect(errText).not.toContain("db_password=hidden");
  });
});
