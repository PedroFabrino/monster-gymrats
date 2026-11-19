import { describe, expect, it } from "vitest";
import type { StoredCheckIn } from "@/types/domain";
import { AnalyticsService } from "./analytics-service";
import { CatalogService } from "./catalog-service";
import { UnauthorizedError, ValidationError } from "./errors";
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

const NOW_ISO = "2026-11-19T01:30:00.000Z";

function storedCheckIn(overrides: Partial<StoredCheckIn> & { readonly id: string }): StoredCheckIn {
  return {
    memberId: SAMPLE_AUTH_USER.id,
    brand: "monster",
    flavorId: "ultra-zero",
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 4,
    priceCents: null,
    caption: "",
    photoPath: `${SAMPLE_AUTH_USER.id}/${overrides.id}.jpg`,
    photoSha256: overrides.id.padEnd(64, "a").slice(0, 64),
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    consumedAt: NOW_ISO,
    postedAt: NOW_ISO,
    retroactive: false,
    unverified: false,
    offBrand: false,
    status: "verified",
    ...overrides,
  };
}

async function seedCheckIns(
  repo: FakeCheckInRepository,
  rows: readonly (Partial<StoredCheckIn> & { readonly id: string })[],
) {
  await Promise.all(rows.map((row) => repo.createCheckIn(storedCheckIn(row))));
}

async function createAnalyticsHarness({
  authenticated = true,
  timezone = "America/Sao_Paulo",
  nowIso = NOW_ISO,
}: {
  readonly authenticated?: boolean;
  readonly timezone?: string;
  readonly nowIso?: string;
} = {}) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const auth = new FakeAuthGateway(authenticated ? SAMPLE_AUTH_USER : null);
  const clock = new FixedClock(nowIso);
  if (authenticated) {
    await profiles.upsert({
      id: SAMPLE_AUTH_USER.id,
      displayName: "Rafa",
      handle: "rafa",
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone,
      signatureFlavorId: "ultra-zero",
    });
  }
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
  const submitted = authenticated
    ? await seeder.submitFlavorRequest({ brand: "monster", name: "Temp Import", series: "Ultra" })
    : null;
  return {
    analytics: new AnalyticsService({ auth, profiles, catalog, checkIns, clock }),
    checkIns,
    provisionalId: submitted === null ? "prov-temp" : submitted.provisionalFlavor.id,
  };
}

describe("AnalyticsService", () => {
  it("enforces auth and query schema validation on personal & global endpoints", async () => {
    const unauth = await createAnalyticsHarness({ authenticated: false });
    await expect(unauth.analytics.getPersonalAnalytics({})).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    const { analytics } = await createAnalyticsHarness();
    await expect(analytics.getPersonalAnalytics({ window: "decade" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(analytics.getPersonalAnalytics({ month: "2026-13" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(analytics.getGlobalFlavorCounts({ window: "hourly" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("computes timezone-aware Monster Streaks and distinguishes Off-Brand calendar days", async () => {
    const { analytics, checkIns } = await createAnalyticsHarness({
      timezone: "America/Sao_Paulo",
      nowIso: "2026-11-19T01:30:00.000Z",
    });

    await seedCheckIns(checkIns, [
      { id: "ci-sp-16", consumedAt: "2026-11-17T01:00:00.000Z" },
      {
        id: "ci-sp-17",
        brand: "redbull",
        flavorId: "redbull-original",
        offBrand: true,
        consumedAt: "2026-11-18T01:00:00.000Z",
      },
      { id: "ci-sp-18", flavorId: "mango-loco", consumedAt: "2026-11-19T01:00:00.000Z" },
    ]);

    const spView = await analytics.getPersonalAnalytics({ window: "month" });
    expect(spView.todayKey).toBe("2026-11-18");
    expect(spView.timezone).toBe("America/Sao_Paulo");
    expect(spView.streak).toEqual({ current: 1, longest: 1 });
    expect(spView.calendar.cells.find((c) => c.key === "2026-11-16")?.kind).toBe("monster");
    expect(spView.calendar.cells.find((c) => c.key === "2026-11-17")?.kind).toBe("offbrand");
    expect(spView.calendar.cells.find((c) => c.key === "2026-11-18")?.kind).toBe("monster");
  });

  it("builds Personal Flavor Dex excluding Off-Brand, voided, and pending_flavor Check-Ins", async () => {
    const { analytics, checkIns, provisionalId } = await createAnalyticsHarness({
      timezone: "UTC",
      nowIso: "2026-11-19T12:00:00.000Z",
    });

    await seedCheckIns(checkIns, [
      { id: "c1", flavorId: "ultra-zero", rating: 5, consumedAt: "2026-11-19T08:00:00.000Z" },
      { id: "c2", flavorId: "ultra-zero", rating: 3, consumedAt: "2026-11-19T10:00:00.000Z" },
      { id: "c3", flavorId: "mango-loco", rating: null, consumedAt: "2026-11-18T11:00:00.000Z" },
      {
        id: "c4",
        brand: "redbull",
        flavorId: "redbull-original",
        offBrand: true,
        consumedAt: "2026-11-19T09:00:00.000Z",
      },
      {
        id: "c5",
        flavorId: provisionalId,
        status: "pending_flavor",
        consumedAt: "2026-11-19T09:30:00.000Z",
      },
      {
        id: "c6",
        flavorId: "original",
        status: "voided",
        consumedAt: "2026-11-19T09:45:00.000Z",
      },
    ]);

    const view = await analytics.getPersonalAnalytics({ window: "week", offBrand: false });
    expect(view.dexProgress.unlocked).toBe(2);
    expect(view.dexItems.find((i) => i.flavorId === "ultra-zero")).toEqual({
      flavorId: "ultra-zero",
      count: 2,
      avgRating: 4,
      ratedCount: 2,
      firstAt: "2026-11-19T08:00:00.000Z",
    });
    expect(view.dexItems.find((i) => i.flavorId === "mango-loco")?.avgRating).toBeNull();
    expect(view.dexItems.some((i) => i.flavorId === "redbull-original")).toBe(false);
    expect(view.dexItems.some((i) => i.flavorId === provisionalId)).toBe(false);
    expect(view.summary).toMatchObject({
      cans: 5,
      monsterCans: 4,
      offBrandCans: 1,
      uniqueFlavors: 3,
    });
    expect(view.flavorCounts).toEqual([
      { flavorId: "ultra-zero", count: 2, rank: 1 },
      { flavorId: "mango-loco", count: 1, rank: 2 },
    ]);

    const offBrandPersonal = await analytics.getPersonalAnalytics({
      window: "week",
      offBrand: true,
    });
    expect(offBrandPersonal.flavorCounts).toEqual([
      { flavorId: "redbull-original", count: 1, rank: 1 },
    ]);
  });

  it("aggregates Global Flavor counts by window without exposing private photo or member data", async () => {
    const { analytics, checkIns } = await createAnalyticsHarness({
      timezone: "UTC",
      nowIso: "2026-11-19T12:00:00.000Z",
    });

    await seedCheckIns(checkIns, [
      {
        id: "g1",
        memberId: "u-alpha",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-18T12:00:00.000Z",
      },
      {
        id: "g2",
        memberId: "u-beta",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-01T12:00:00.000Z",
      },
      {
        id: "g3",
        memberId: "u-gamma",
        flavorId: "mango-loco",
        consumedAt: "2026-06-01T12:00:00.000Z",
      },
      {
        id: "g4",
        memberId: "u-gamma",
        brand: "redbull",
        flavorId: "redbull-sugarfree",
        offBrand: true,
        consumedAt: "2026-11-18T12:00:00.000Z",
      },
      {
        id: "g-voided",
        memberId: "u-gamma",
        flavorId: "ultra-zero",
        status: "voided",
        consumedAt: "2026-11-18T12:00:00.000Z",
      },
      {
        id: "g-pending",
        memberId: "u-gamma",
        flavorId: "prov-pending",
        status: "pending_flavor",
        consumedAt: "2026-11-18T12:00:00.000Z",
      },
    ]);

    const weekGlobal = await analytics.getGlobalFlavorCounts({ window: "week", offBrand: false });
    expect(weekGlobal).toEqual({
      window: "week",
      offBrand: false,
      totalCans: 1,
      items: [{ flavorId: "ultra-zero", count: 1, rank: 1 }],
    });

    const allGlobal = await analytics.getGlobalFlavorCounts({ window: "all", offBrand: false });
    expect(allGlobal.totalCans).toBe(3);
    expect(allGlobal.items).toEqual([
      { flavorId: "ultra-zero", count: 2, rank: 1 },
      { flavorId: "mango-loco", count: 1, rank: 2 },
    ]);

    const serialized = JSON.stringify(allGlobal);
    expect(serialized).not.toContain("photoPath");
    expect(serialized).not.toContain("photoSha256");
    expect(serialized).not.toContain("u-alpha");
    expect(serialized).not.toContain("u-beta");

    const offBrandGlobal = await analytics.getGlobalFlavorCounts({
      window: "week",
      offBrand: true,
    });
    expect(offBrandGlobal).toEqual({
      window: "week",
      offBrand: true,
      totalCans: 1,
      items: [{ flavorId: "redbull-sugarfree", count: 1, rank: 1 }],
    });
  });

  it("defaults missing member profile timezone to UTC and handles empty check-ins", async () => {
    const service = new AnalyticsService({
      auth: new FakeAuthGateway(SAMPLE_AUTH_USER),
      profiles: new FakeMemberProfileRepository(),
      catalog: new FakeCatalogRepository(),
      checkIns: new FakeCheckInRepository(),
      clock: new FixedClock("2026-11-19T01:30:00.000Z"),
    });
    const res = await service.getPersonalAnalytics({ window: "all" });
    expect(res.timezone).toBe("UTC");
    expect(res.todayKey).toBe("2026-11-19");
    expect(res.streak).toEqual({ current: 0, longest: 0 });
    expect(res.dexProgress).toEqual({ unlocked: 0, total: 0, pct: 0 });
    expect(res.flavorCounts).toEqual([]);
  });
});
