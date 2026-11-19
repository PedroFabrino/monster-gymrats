import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import { CreateCheckInInputSchema, evaluateCheckInTiming } from "./check-in";
import { addHours } from "./time";
import { VisionDetectionSchema, interpretVisionDetection, lookupBarcode } from "./vision";

describe("VisionDetectionSchema and interpretVisionDetection", () => {
  it("validates structured Vision outputs and maps matches with runners-up", () => {
    const detection = VisionDetectionSchema.parse({
      isBeverageCan: true,
      isMonsterCan: true,
      detectedBrandSlug: "monster",
      flavorGuess: "Monster Ultra Zero",
      topMatches: [
        { flavorId: "nitro-super-dry", confidence: 0.41 },
        { flavorId: "ultra-zero", confidence: 0.96 },
      ],
      reason: "Matte white textured can with silver top",
    });

    const result = interpretVisionDetection(detection, FLAVORS);
    expect(result).toEqual({
      kind: "match",
      flavorId: "ultra-zero",
      confidence: 0.96,
      runnersUp: [{ flavorId: "nitro-super-dry", confidence: 0.41 }],
    });
  });

  it("maps non-can, low-confidence, and unknown catalog items accurately", () => {
    expect(
      interpretVisionDetection(
        {
          isBeverageCan: false,
          isMonsterCan: false,
          detectedBrandSlug: null,
          flavorGuess: null,
          topMatches: [],
          reason: "Keyboard on desk",
        },
        FLAVORS,
      ),
    ).toEqual({ kind: "non_can" });

    expect(
      interpretVisionDetection(
        {
          isBeverageCan: true,
          isMonsterCan: true,
          detectedBrandSlug: "monster",
          flavorGuess: null,
          topMatches: [{ flavorId: "mango-loco", confidence: 0.42 }],
          reason: "Dark room shot",
        },
        FLAVORS,
      ),
    ).toEqual({
      kind: "low_confidence",
      candidates: [{ flavorId: "mango-loco", confidence: 0.42 }],
    });

    expect(
      interpretVisionDetection(
        {
          isBeverageCan: true,
          isMonsterCan: true,
          detectedBrandSlug: "monster",
          flavorGuess: "Ultra Fantasy Kyoto",
          topMatches: [{ flavorId: "unlisted-id", confidence: 0.9 }],
          reason: "Regional import",
        },
        FLAVORS,
      ),
    ).toEqual({
      kind: "not_in_catalog",
      guessName: "Ultra Fantasy Kyoto",
      brand: "monster",
    });
  });
});

describe("barcode lookup equivalence", () => {
  it("matches exact barcodes, spaced/dashed codes, and 12-digit UPC / 13-digit EAN equivalents", () => {
    expect(lookupBarcode("070910166299", FLAVORS)?.id).toBe("mango-loco");
    expect(lookupBarcode("0709-1016-6299", FLAVORS)?.id).toBe("mango-loco");
    expect(lookupBarcode("0070910166299", FLAVORS)?.id).toBe("mango-loco");
    expect(lookupBarcode("611269991007", FLAVORS)?.id).toBe("redbull-original");
    expect(lookupBarcode("000000000000", FLAVORS)).toBeNull();
  });
});

describe("evaluateCheckInTiming", () => {
  const nowIso = "2026-11-18T21:30:00.000Z";

  it("enforces immediate, 1h threshold, and 24h retroactive boundary for consumedAt and EXIF", () => {
    expect(
      evaluateCheckInTiming({ consumedAt: nowIso, exifCapturedAt: null, postedAt: nowIso }),
    ).toEqual({
      ok: true,
      retroactive: false,
      effectiveConsumedAt: nowIso,
    });

    expect(
      evaluateCheckInTiming({
        consumedAt: addHours(nowIso, -0.9),
        exifCapturedAt: null,
        postedAt: nowIso,
      }),
    ).toMatchObject({ ok: true, retroactive: false });

    expect(
      evaluateCheckInTiming({
        consumedAt: addHours(nowIso, -24),
        exifCapturedAt: null,
        postedAt: nowIso,
      }),
    ).toMatchObject({ ok: true, retroactive: true });

    expect(
      evaluateCheckInTiming({
        consumedAt: addHours(nowIso, -24.01),
        exifCapturedAt: null,
        postedAt: nowIso,
      }),
    ).toEqual({ ok: false, reason: "too_old" });

    expect(
      evaluateCheckInTiming({
        consumedAt: addHours(nowIso, 0.25),
        exifCapturedAt: null,
        postedAt: nowIso,
      }),
    ).toEqual({ ok: false, reason: "future" });
  });

  it("uses earlier EXIF capture timestamp to badge retroactive and enforce 24h cap", () => {
    const exif3h = addHours(nowIso, -3);
    expect(
      evaluateCheckInTiming({ consumedAt: nowIso, exifCapturedAt: exif3h, postedAt: nowIso }),
    ).toEqual({
      ok: true,
      retroactive: true,
      effectiveConsumedAt: exif3h,
    });

    expect(
      evaluateCheckInTiming({
        consumedAt: nowIso,
        exifCapturedAt: addHours(nowIso, -20 / 60),
        postedAt: nowIso,
      }),
    ).toMatchObject({ ok: true, retroactive: true });

    expect(
      evaluateCheckInTiming({
        consumedAt: nowIso,
        exifCapturedAt: addHours(nowIso, -2 / 60),
        postedAt: nowIso,
      }),
    ).toMatchObject({ ok: true, retroactive: false });

    expect(
      evaluateCheckInTiming({
        consumedAt: nowIso,
        exifCapturedAt: addHours(nowIso, -25),
        postedAt: nowIso,
      }),
    ).toEqual({ ok: false, reason: "too_old" });
  });
});

describe("CreateCheckInInputSchema", () => {
  it("validates payload fields and rejects invalid override, timestamps, or non-raster photo URLs", () => {
    const valid = CreateCheckInInputSchema.parse({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: 299,
      caption: "Morning zero",
      consumedAt: "2026-11-18T21:00:00.000Z",
      photoDataUrl: "data:image/jpeg;base64,AQIDBA==",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
    });
    expect(valid.flavorId).toBe("ultra-zero");

    expect(() =>
      CreateCheckInInputSchema.parse({
        ...valid,
        flavorId: null,
        flavorRequest: null,
      }),
    ).toThrow();
    expect(() =>
      CreateCheckInInputSchema.parse({ ...valid, consumedAt: "not-a-timestamp" }),
    ).toThrow();
    expect(() =>
      CreateCheckInInputSchema.parse({ ...valid, exifCapturedAt: "bad-exif" }),
    ).toThrow();
    expect(() =>
      CreateCheckInInputSchema.parse({
        ...valid,
        photoDataUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      }),
    ).toThrow();
  });
});
