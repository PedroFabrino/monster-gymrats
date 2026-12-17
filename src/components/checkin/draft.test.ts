import { describe, expect, it } from "vitest";
import { SAMPLE_PRESETS } from "@/data/presets";
import { FLAVORS } from "@/data/flavors";
import { canContinue, initialDraft, manualFallbackDraft } from "./draft";
import type { UploadedPhotoCapture } from "./photo-processor";

const PRESET = SAMPLE_PRESETS[0];
const PHOTO: UploadedPhotoCapture = {
  dataUrl: "data:image/png;base64,AAAA",
  sha256: "a".repeat(64),
  pHash: "0".repeat(16),
  exifCapturedAt: null,
};

function requirePreset() {
  if (PRESET === undefined) throw new Error("sample preset missing");
  return PRESET;
}

describe("manualFallbackDraft", () => {
  it("starts with no flavor, an unverified badge, and the captured photo attached", () => {
    const draft = manualFallbackDraft({
      preset: requirePreset(),
      photo: PHOTO,
      catalog: FLAVORS,
      retroHours: 3,
    });
    expect(draft.flavorId).toBeNull();
    expect(draft.request).toBeNull();
    expect(draft.unverified).toBe(true);
    expect(draft.uploadedPhoto).toBe(PHOTO);
    expect(draft.retroHours).toBe(3);
    expect(draft.result).toEqual({ kind: "low_confidence", candidates: [] });
  });

  it("cannot continue until the Member picks a flavor or names a Flavor Request", () => {
    const draft = manualFallbackDraft({
      preset: requirePreset(),
      photo: PHOTO,
      catalog: FLAVORS,
      retroHours: 0,
    });
    expect(canContinue(draft)).toBe(false);
    expect(canContinue({ ...draft, request: { name: "   ", series: "Ultra" } })).toBe(false);
    expect(canContinue({ ...draft, request: { name: "Mango Loco", series: "Juice" } })).toBe(true);
    const first = FLAVORS[0];
    if (first === undefined) throw new Error("catalog empty");
    expect(canContinue({ ...draft, flavorId: first.id })).toBe(true);
  });

  it("matches initialDraft for a low-confidence unverified result with the same preset", () => {
    const manual = manualFallbackDraft({
      preset: requirePreset(),
      photo: PHOTO,
      catalog: FLAVORS,
      retroHours: 0,
    });
    const plain = initialDraft({
      preset: requirePreset(),
      result: { kind: "low_confidence", candidates: [] },
      catalog: FLAVORS,
      unverified: true,
    });
    expect(manual.brand).toBe(plain.brand);
    expect(manual.volumeMl).toBe(plain.volumeMl);
    expect(manual.flavorId).toBe(plain.flavorId);
    expect(manual.request).toEqual(plain.request);
    expect(manual.unverified).toBe(plain.unverified);
  });
});
