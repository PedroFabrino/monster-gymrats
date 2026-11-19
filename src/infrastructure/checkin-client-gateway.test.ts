import { afterEach, describe, expect, it, vi } from "vitest";
import { FLAVORS } from "@/data/flavors";
import { createBrowserCheckInGateway } from "./checkin-client-gateway";

describe("createBrowserCheckInGateway", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("loads catalog from GET /api/catalog and surfaces errors or AbortError cleanly", async () => {
    const gateway = createBrowserCheckInGateway();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          brands: [{ slug: "monster", name: "Monster Energy", isPrimaryMonster: true }],
          flavors: FLAVORS.slice(0, 2),
        }),
        { status: 200 },
      ),
    );
    const loaded = await gateway.listCatalog();
    expect(loaded).toMatchObject({ ok: true, brands: expect.any(Array) });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ nope: 1 }), { status: 200 }));
    expect(await gateway.listCatalog()).toEqual({
      ok: false,
      message: "Unexpected catalog response",
    });

    const controller = new AbortController();
    controller.abort();
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("Aborted", "AbortError"));
    await expect(gateway.listCatalog(controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("handles identifyByVision, identifyByBarcode, and createCheckIn contracts", async () => {
    const gateway = createBrowserCheckInGateway();

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          mode: "barcode",
          flavor: FLAVORS[0],
        }),
        { status: 200 },
      ),
    );
    expect(await gateway.identifyByBarcode("070910000000")).toMatchObject({
      ok: true,
      mode: "barcode",
      flavor: { id: FLAVORS[0]?.id },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "DUPLICATE_PHOTO", message: "Duplicate photo detected" },
        }),
        { status: 409 },
      ),
    );
    const dup = await gateway.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "",
      consumedAt: "2026-11-18T21:00:00.000Z",
      photoDataUrl: "data:image/jpeg;base64,AQIDBA==",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
    });
    expect(dup).toEqual({
      ok: false,
      code: "DUPLICATE_PHOTO",
      message: "Duplicate photo detected",
    });

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await gateway.identifyByVision("data:image/jpeg;base64,AQIDBA==")).toEqual({
      ok: false,
      message: "Network error contacting can identification service",
    });
  });
});
