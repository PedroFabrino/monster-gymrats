import type { BrowserCheckInGateway } from "@/application/ports";
import { SAMPLE_PRESETS } from "@/data/presets";
import { evaluateCheckInTiming } from "@/domain/check-in";
import type { Flavor } from "@/types/domain";
import type { CaptureSource } from "./CaptureStep";
import { inferRetroHours } from "./check-in-payload";
import { initialDraft, type CheckInDraft } from "./draft";
import { processUploadedPhoto, type UploadedPhotoCapture } from "./photo-processor";

const FALLBACK_PRESET = SAMPLE_PRESETS[0];

export type UploadOutcome =
  | { readonly kind: "error"; readonly message: string }
  | {
      readonly kind: "vision_error";
      readonly photo: UploadedPhotoCapture;
      readonly message: string;
    }
  | {
      readonly kind: "identified";
      readonly source: CaptureSource;
      readonly photo: UploadedPhotoCapture;
      readonly result: Parameters<typeof initialDraft>[0]["result"];
    };

export async function runUploadWorkflow(opts: {
  readonly file: File;
  readonly realNowIso: string;
  readonly gateway: BrowserCheckInGateway;
  readonly signal: AbortSignal;
  readonly onScanning: (source: CaptureSource | null) => void;
  readonly onPhoto: (photo: UploadedPhotoCapture) => void;
}): Promise<UploadOutcome | null> {
  if (FALLBACK_PRESET === undefined) return null;
  const photo = await processUploadedPhoto(opts.file);
  const timing = evaluateCheckInTiming({
    consumedAt: opts.realNowIso,
    exifCapturedAt: photo.exifCapturedAt,
    postedAt: opts.realNowIso,
  });
  if (!timing.ok) {
    return {
      kind: "error",
      message:
        timing.reason === "future"
          ? "Photo EXIF capture time cannot be in the future."
          : "Photo EXIF capture time must be within 24 hours.",
    };
  }
  const source: CaptureSource = { preset: FALLBACK_PRESET, previewUrl: photo.dataUrl };
  opts.onPhoto(photo);
  opts.onScanning(source);
  const identified = await opts.gateway.identifyByVision(photo.dataUrl, opts.signal);
  if (opts.signal.aborted) return null;
  opts.onScanning(null);
  if (!identified.ok) {
    return {
      kind: "vision_error",
      photo,
      message: `${identified.message}. Pick a flavor or scan its barcode manually.`,
    };
  }
  return { kind: "identified", source, photo, result: identified.result };
}

export function canSkipScan(
  scanning: CaptureSource | null,
  photo: UploadedPhotoCapture | null,
): boolean {
  return scanning !== null && scanning.previewUrl !== null && photo !== null;
}

export function applyOutcome(opts: {
  readonly outcome: UploadOutcome | null;
  readonly catalog: readonly Flavor[];
  readonly realNowIso: string;
  readonly setError: (message: string | null) => void;
  readonly setCapturedPhoto: (photo: UploadedPhotoCapture | null) => void;
  readonly setNonCan: (v: CaptureSource | null) => void;
  readonly setDraft: (v: CheckInDraft | null) => void;
}): void {
  const { outcome } = opts;
  if (outcome === null) return;
  if (outcome.kind === "error") return opts.setError(outcome.message);
  if (outcome.kind === "vision_error") {
    opts.setCapturedPhoto(outcome.photo);
    return opts.setError(outcome.message);
  }
  if (outcome.result.kind === "non_can") {
    opts.setCapturedPhoto(outcome.photo);
    return opts.setNonCan(outcome.source);
  }
  opts.setDraft(
    initialDraft({
      preset: outcome.source.preset,
      result: outcome.result,
      catalog: opts.catalog,
      unverified: false,
      uploadedPhoto: outcome.photo,
      retroHours: inferRetroHours(outcome.photo.exifCapturedAt, opts.realNowIso),
    }),
  );
}
