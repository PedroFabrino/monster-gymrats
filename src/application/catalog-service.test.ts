import { describe, expect, it } from "vitest";
import type { VisionDetection } from "@/domain/vision";
import { CatalogService } from "./catalog-service";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "./test-fakes";

function createHarness(opts?: {
  readonly authenticated?: boolean;
  readonly detection?: VisionDetection;
}) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const vision = new FakeVisionGateway(
    opts?.detection ?? {
      isBeverageCan: true,
      isMonsterCan: true,
      detectedBrandSlug: "monster",
      flavorGuess: "Monster Ultra Zero",
      topMatches: [{ flavorId: "ultra-zero", confidence: 0.96 }],
      reason: "White textured Ultra can",
    },
  );
  const service = new CatalogService({
    auth: new FakeAuthGateway(opts?.authenticated === false ? null : SAMPLE_AUTH_USER),
    catalog,
    checkIns,
    vision,
    clock: new FixedClock("2026-11-18T21:30:00.000Z"),
    ids: new SequentialIds(),
  });
  return { service, catalog, checkIns, vision };
}

describe("CatalogService", () => {
  it("seeds canonical Brands and 60+ Monster + off-brand Flavors idempotently", async () => {
    const { service } = createHarness();
    const first = await service.seedCanonicalCatalog();
    const second = await service.seedCanonicalCatalog();

    expect(first.brandsCount).toBe(3);
    expect(first.flavorsCount).toBeGreaterThanOrEqual(64);
    expect(second).toEqual(first);

    const view = await service.listCatalog();
    expect(view.flavors.length).toBe(first.flavorsCount);
  });

  it("identifies cans via VisionGateway prompt and resolves deterministic barcodes", async () => {
    const { service, vision } = createHarness();
    await service.seedCanonicalCatalog();

    const visionResult = await service.identifyCanPhoto({
      requireAuth: false,
      photoDataUrl: "data:image/jpeg;base64,AQIDBA==",
    });
    expect(vision.lastPrompt).toContain("ultra-zero");
    expect(visionResult.detection.isMonsterCan).toBe(true);
    expect(visionResult.result).toMatchObject({ kind: "match", flavorId: "ultra-zero" });

    expect((await service.lookupByBarcode("0070910166299"))?.id).toBe("mango-loco");
    expect((await service.lookupByBarcode("611269991007"))?.id).toBe("redbull-original");
    expect(await service.lookupByBarcode("000000000000")).toBeNull();
  });

  it("enforces auth when submitting a Flavor Request and creates provisional catalog entry", async () => {
    const unauth = createHarness({ authenticated: false });
    await unauth.service.seedCanonicalCatalog();
    await expect(
      unauth.service.submitFlavorRequest({
        brand: "monster",
        name: "Ultra Yuzu KR",
        series: "Ultra",
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    const { service, catalog } = createHarness();
    await service.seedCanonicalCatalog();
    const created = await service.submitFlavorRequest({
      brand: "monster",
      name: "  Ultra Yuzu KR  ",
      series: "Ultra",
      barcode: "8801234567890",
    });

    expect(created.provisionalFlavor.catalogStatus).toBe("provisional");
    expect(created.provisionalFlavor.name).toBe("Ultra Yuzu KR");
    expect(created.request.status).toBe("pending");
    expect((await catalog.findFlavorById(created.provisionalFlavor.id))?.catalogStatus).toBe(
      "provisional",
    );
  });

  it("merges approved Flavor Requests and upgrades pending Check-Ins without touching voided ones", async () => {
    const { service, catalog, checkIns, vision } = createHarness();
    await service.seedCanonicalCatalog();

    const submitted = await service.submitFlavorRequest({
      brand: "monster",
      name: "Papillon Temp",
      series: "Juice",
    });
    await checkIns.createCheckIn({
      id: "ci-pending",
      memberId: SAMPLE_AUTH_USER.id,
      brand: "monster",
      flavorId: submitted.provisionalFlavor.id,
      requestedFlavorName: "Papillon Temp",
      volumeMl: 473,
      rating: 4,
      priceCents: null,
      caption: "",
      photoPath: null,
      photoSha256: "a".repeat(64),
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      consumedAt: "2026-11-18T21:00:00.000Z",
      postedAt: "2026-11-18T21:10:00.000Z",
      retroactive: false,
      unverified: false,
      offBrand: false,
      status: "pending_flavor",
    });
    await checkIns.createCheckIn({
      id: "ci-voided",
      memberId: SAMPLE_AUTH_USER.id,
      brand: "monster",
      flavorId: submitted.provisionalFlavor.id,
      requestedFlavorName: "Papillon Temp",
      volumeMl: 473,
      rating: 4,
      priceCents: null,
      caption: "",
      photoPath: null,
      photoSha256: "b".repeat(64),
      photoPhash: "fedcba9876543210",
      exifCapturedAt: null,
      consumedAt: "2026-11-18T21:00:00.000Z",
      postedAt: "2026-11-18T21:11:00.000Z",
      retroactive: false,
      unverified: false,
      offBrand: false,
      status: "voided",
    });

    const reviewerService = new CatalogService({
      auth: new FakeAuthGateway({ ...SAMPLE_AUTH_USER, id: "u-moderator" }),
      catalog,
      checkIns,
      vision,
      clock: new FixedClock("2026-11-18T21:30:00.000Z"),
      ids: new SequentialIds(),
    });
    const merged = await reviewerService.mergeFlavorRequest({
      requestId: submitted.request.id,
      targetFlavorId: "papillon",
    });
    expect(merged.upgradedCheckInsCount).toBe(1);
    expect(merged.request.status).toBe("merged");
    expect((await catalog.findFlavorById(submitted.provisionalFlavor.id))?.catalogStatus).toBe(
      "merged",
    );
    expect(
      (await service.listCatalog()).flavors.some((f) => f.id === submitted.provisionalFlavor.id),
    ).toBe(false);
    expect(checkIns.records.find((r) => r.id === "ci-pending")).toMatchObject({
      flavorId: "papillon",
      status: "verified",
    });
    expect(checkIns.records.find((r) => r.id === "ci-voided")?.status).toBe("voided");

    await expect(
      service.mergeFlavorRequest({ requestId: submitted.request.id, targetFlavorId: "papillon" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.mergeFlavorRequest({ requestId: "missing", targetFlavorId: "papillon" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.mergeFlavorRequest({ requestId: submitted.request.id, targetFlavorId: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
