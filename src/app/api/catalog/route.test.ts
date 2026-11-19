import { describe, expect, it } from "vitest";
import { CatalogService } from "@/application/catalog-service";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import { handleGetCatalog, handleMergeFlavorRequest, handlePostFlavorRequest } from "./handlers";

function makeCatalogService(authenticated = true) {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const vision = new FakeVisionGateway({
    isBeverageCan: true,
    isMonsterCan: true,
    detectedBrandSlug: "monster",
    flavorGuess: "Ultra Zero",
    topMatches: [{ flavorId: "ultra-zero", confidence: 0.96 }],
    reason: "White textured can",
  });
  return {
    checkIns,
    service: new CatalogService({
      auth: new FakeAuthGateway(authenticated ? SAMPLE_AUTH_USER : null),
      catalog,
      checkIns,
      vision,
      clock: new FixedClock("2026-11-18T21:30:00.000Z"),
      ids: new SequentialIds(),
    }),
  };
}

describe("catalog and flavor request route handlers", () => {
  it("lists seeded brands and flavors on GET /api/catalog", async () => {
    const { service } = makeCatalogService();
    await service.seedCanonicalCatalog();
    const res = await handleGetCatalog(service);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      brands: expect.any(Array),
      flavors: expect.arrayContaining([expect.objectContaining({ id: "ultra-zero" })]),
    });
  });

  it("enforces 503, 401, 400, and 201 on POST /api/catalog/requests", async () => {
    expect(
      (
        await handlePostFlavorRequest(
          new Request("https://app.test/api/catalog/requests", { method: "POST", body: "{}" }),
          null,
        )
      ).status,
    ).toBe(503);

    const unauth = makeCatalogService(false);
    expect(
      (
        await handlePostFlavorRequest(
          new Request("https://app.test/api/catalog/requests", {
            method: "POST",
            body: JSON.stringify({ brand: "monster", name: "Yuzu", series: "Ultra" }),
          }),
          unauth.service,
        )
      ).status,
    ).toBe(401);

    const { service } = makeCatalogService(true);
    expect(
      (
        await handlePostFlavorRequest(
          new Request("https://app.test/api/catalog/requests", { method: "POST", body: "{bad" }),
          service,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handlePostFlavorRequest(
          new Request("https://app.test/api/catalog/requests", {
            method: "POST",
            body: JSON.stringify({ brand: "monster", name: "", series: "Ultra" }),
          }),
          service,
        )
      ).status,
    ).toBe(400);

    const okRes = await handlePostFlavorRequest(
      new Request("https://app.test/api/catalog/requests", {
        method: "POST",
        body: JSON.stringify({ brand: "monster", name: "Ultra Yuzu", series: "Ultra" }),
      }),
      service,
    );
    expect(okRes.status).toBe(201);
    expect(await okRes.json()).toMatchObject({
      provisionalFlavor: { catalogStatus: "provisional", name: "Ultra Yuzu" },
      request: { status: "pending", requestedName: "Ultra Yuzu" },
    });
  });

  it("handles merge 401, 404, 200, and sanitized 500 errors", async () => {
    const unauth = makeCatalogService(false);
    const unauthRes = await handleMergeFlavorRequest(
      new Request("https://app.test/api/catalog/requests/fr-1/merge", {
        method: "POST",
        body: JSON.stringify({ targetFlavorId: "ultra-zero" }),
      }),
      { requestId: "fr-1", service: unauth.service },
    );
    expect(unauthRes.status).toBe(401);

    const { service } = makeCatalogService(true);
    await service.seedCanonicalCatalog();
    const submitted = await service.submitFlavorRequest({
      brand: "monster",
      name: "Ultra Yuzu",
      series: "Ultra",
    });

    const missing = await handleMergeFlavorRequest(
      new Request("https://app.test/api/catalog/requests/missing/merge", {
        method: "POST",
        body: JSON.stringify({ targetFlavorId: "ultra-zero" }),
      }),
      { requestId: "missing", service },
    );
    expect(missing.status).toBe(404);

    const merged = await handleMergeFlavorRequest(
      new Request(`https://app.test/api/catalog/requests/${submitted.request.id}/merge`, {
        method: "POST",
        body: JSON.stringify({ targetFlavorId: "ultra-zero" }),
      }),
      { requestId: submitted.request.id, service },
    );
    expect(merged.status).toBe(200);
    expect(await merged.json()).toMatchObject({
      request: { status: "merged", mergedIntoFlavorId: "ultra-zero" },
    });

    const failingRepo = new FakeCatalogRepository();
    failingRepo.findFlavorRequestById = async () => {
      throw new Error("postgres secret password=leaked");
    };
    const brokenService = new CatalogService({
      auth: new FakeAuthGateway(SAMPLE_AUTH_USER),
      catalog: failingRepo,
      checkIns: new FakeCheckInRepository(),
      vision: new FakeVisionGateway({
        isBeverageCan: true,
        isMonsterCan: true,
        detectedBrandSlug: "monster",
        flavorGuess: null,
        topMatches: [],
        reason: "unused",
      }),
      clock: new FixedClock("2026-11-18T21:30:00.000Z"),
      ids: new SequentialIds(),
    });
    const serverErrRes = await handleMergeFlavorRequest(
      new Request("https://app.test/api/catalog/requests/fr-1/merge", {
        method: "POST",
        body: JSON.stringify({ targetFlavorId: "ultra-zero" }),
      }),
      { requestId: "fr-1", service: brokenService },
    );
    expect(serverErrRes.status).toBe(500);
    const errText = await serverErrRes.text();
    expect(errText).toContain("INTERNAL_ERROR");
    expect(errText).not.toContain("password=leaked");
  });
});
