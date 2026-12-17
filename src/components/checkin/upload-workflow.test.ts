import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserCheckInGateway } from "@/application/ports";
import { SAMPLE_PRESETS } from "@/data/presets";
import { applyOutcome, canSkipScan, runUploadWorkflow } from "./upload-workflow";
import { processUploadedPhoto, type UploadedPhotoCapture } from "./photo-processor";

vi.mock("./photo-processor", () => ({ processUploadedPhoto: vi.fn() }));

const NOW = "2026-01-02T12:00:00.000Z";
const FRESH = "2026-01-02T11:00:00.000Z";
const STALE = "2026-01-01T11:00:00.000Z";

function photo(exifCapturedAt: string | null): UploadedPhotoCapture {
  return {
    dataUrl: "data:image/png;base64,AAAA",
    sha256: "a".repeat(64),
    pHash: "0".repeat(16),
    exifCapturedAt,
  };
}

function setup(exif: string | null) {
  const captured = photo(exif);
  vi.mocked(processUploadedPhoto).mockResolvedValue(captured);
  const identifyByVision = vi.fn();
  const gateway = { identifyByVision } as unknown as BrowserCheckInGateway;
  const onScanning = vi.fn();
  const onPhoto = vi.fn();
  const controller = new AbortController();
  const run = () =>
    runUploadWorkflow({
      file: new File(["x"], "can.png"),
      realNowIso: NOW,
      gateway,
      signal: controller.signal,
      onScanning,
      onPhoto,
    });
  return { captured, identifyByVision, onScanning, onPhoto, controller, run };
}

describe("runUploadWorkflow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports the photo before identifying and returns an identified outcome", async () => {
    const s = setup(FRESH);
    const order: string[] = [];
    s.onPhoto.mockImplementation(() => order.push("photo"));
    s.identifyByVision.mockImplementation(async () => {
      order.push("identify");
      return { ok: true, result: { kind: "invalid" } };
    });
    const outcome = await s.run();
    expect(order).toEqual(["photo", "identify"]);
    expect(outcome?.kind).toBe("identified");
  });

  it("rejects a stale EXIF photo without exposing it or calling Vision", async () => {
    const s = setup(STALE);
    const outcome = await s.run();
    expect(outcome?.kind).toBe("error");
    expect(s.onPhoto).not.toHaveBeenCalled();
    expect(s.identifyByVision).not.toHaveBeenCalled();
  });

  it("returns null when aborted and never clears scanning", async () => {
    const s = setup(FRESH);
    s.identifyByVision.mockImplementation(async () => {
      s.controller.abort();
      return { ok: true, result: { kind: "invalid" } };
    });
    expect(await s.run()).toBeNull();
    expect(s.onScanning).toHaveBeenCalledTimes(1);
    expect(s.onScanning).not.toHaveBeenCalledWith(null);
  });

  it("returns a vision_error with the photo when Vision fails", async () => {
    const s = setup(FRESH);
    s.identifyByVision.mockResolvedValue({ ok: false, message: "down" });
    const outcome = await s.run();
    expect(outcome?.kind).toBe("vision_error");
    if (outcome?.kind === "vision_error") expect(outcome.photo).toBe(s.captured);
  });

  it("rejects a future EXIF photo without exposing it or calling Vision", async () => {
    const s = setup("2026-01-02T13:00:00.000Z");
    const outcome = await s.run();
    expect(outcome).toEqual({
      kind: "error",
      message: "Photo EXIF capture time cannot be in the future.",
    });
    expect(s.onPhoto).not.toHaveBeenCalled();
    expect(s.identifyByVision).not.toHaveBeenCalled();
  });
});

function setters() {
  return {
    setError: vi.fn(),
    setCapturedPhoto: vi.fn(),
    setNonCan: vi.fn(),
    setDraft: vi.fn(),
  };
}

function source() {
  const preset = SAMPLE_PRESETS[0];
  if (preset === undefined) throw new Error("Missing sample preset");
  return { preset, previewUrl: photo(FRESH).dataUrl };
}

describe("applyOutcome", () => {
  it("does nothing for a null outcome", () => {
    const s = setters();
    applyOutcome({ outcome: null, catalog: [], realNowIso: NOW, ...s });
    for (const fn of Object.values(s)) expect(fn).not.toHaveBeenCalled();
  });

  it("sets only the error for an error outcome", () => {
    const s = setters();
    applyOutcome({
      outcome: { kind: "error", message: "m" },
      catalog: [],
      realNowIso: NOW,
      ...s,
    });
    expect(s.setError).toHaveBeenCalledWith("m");
    expect(s.setCapturedPhoto).not.toHaveBeenCalled();
    expect(s.setNonCan).not.toHaveBeenCalled();
    expect(s.setDraft).not.toHaveBeenCalled();
  });

  it("keeps the photo and sets the error for a vision_error outcome", () => {
    const s = setters();
    const p = photo(FRESH);
    applyOutcome({
      outcome: { kind: "vision_error", photo: p, message: "m" },
      catalog: [],
      realNowIso: NOW,
      ...s,
    });
    expect(s.setCapturedPhoto).toHaveBeenCalledWith(p);
    expect(s.setError).toHaveBeenCalledWith("m");
    expect(s.setDraft).not.toHaveBeenCalled();
  });

  it("stores the photo and source for a non_can result", () => {
    const s = setters();
    const p = photo(FRESH);
    const src = source();
    applyOutcome({
      outcome: { kind: "identified", source: src, photo: p, result: { kind: "non_can" } },
      catalog: [],
      realNowIso: NOW,
      ...s,
    });
    expect(s.setCapturedPhoto).toHaveBeenCalledWith(p);
    expect(s.setNonCan).toHaveBeenCalledWith(src);
    expect(s.setDraft).not.toHaveBeenCalled();
  });

  it("builds an unverified=false draft for an invalid result", () => {
    const s = setters();
    const p = photo(FRESH);
    applyOutcome({
      outcome: { kind: "identified", source: source(), photo: p, result: { kind: "invalid" } },
      catalog: [],
      realNowIso: NOW,
      ...s,
    });
    expect(s.setDraft).toHaveBeenCalledTimes(1);
    const draft = s.setDraft.mock.calls[0]?.[0];
    expect(draft).toMatchObject({ unverified: false, uploadedPhoto: p, flavorId: null });
  });
});

describe("canSkipScan", () => {
  it("is true for an uploaded preview with a captured photo", () => {
    expect(canSkipScan(source(), photo(FRESH))).toBe(true);
  });

  it("is false when not scanning", () => {
    expect(canSkipScan(null, photo(FRESH))).toBe(false);
  });

  it("is false for a preset scan without a preview", () => {
    expect(canSkipScan({ ...source(), previewUrl: null }, photo(FRESH))).toBe(false);
  });

  it("is false when no photo was captured", () => {
    expect(canSkipScan(source(), null)).toBe(false);
  });
});
