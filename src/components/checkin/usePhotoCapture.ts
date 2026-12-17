"use client";

import { useEffect, useRef, useState } from "react";
import type { BrowserCheckInGateway } from "@/application/ports";
import { SAMPLE_PRESETS } from "@/data/presets";
import { useCheckInGateway } from "@/state/CheckInGatewayProvider";
import type { Flavor } from "@/types/domain";
import type { CaptureSource } from "./CaptureStep";
import { inferRetroHours } from "./check-in-payload";
import { manualFallbackDraft, type CheckInDraft } from "./draft";
import type { UploadedPhotoCapture } from "./photo-processor";
import { applyOutcome, runUploadWorkflow } from "./upload-workflow";

const FALLBACK_PRESET = SAMPLE_PRESETS[0];

function buildManualFallbackDraft(
  photo: UploadedPhotoCapture,
  catalog: readonly Flavor[],
  realNowIso: string,
): CheckInDraft | null {
  if (FALLBACK_PRESET === undefined) return null;
  return manualFallbackDraft({
    preset: FALLBACK_PRESET,
    photo,
    catalog,
    retroHours: inferRetroHours(photo.exifCapturedAt, realNowIso),
  });
}

async function executeUploadAttempt(opts: {
  readonly file: File;
  readonly catalog: readonly Flavor[];
  readonly gateway: BrowserCheckInGateway;
  readonly controller: AbortController;
  readonly setError: (message: string | null) => void;
  readonly setCapturedPhoto: (photo: UploadedPhotoCapture | null) => void;
  readonly setScanning: (v: CaptureSource | null) => void;
  readonly setNonCan: (v: CaptureSource | null) => void;
  readonly setDraft: (v: CheckInDraft | null) => void;
}) {
  const realNowIso = new Date().toISOString();
  try {
    const outcome = await runUploadWorkflow({
      file: opts.file,
      realNowIso,
      gateway: opts.gateway,
      signal: opts.controller.signal,
      onScanning: opts.setScanning,
      onPhoto: opts.setCapturedPhoto,
    });
    applyOutcome({
      outcome,
      catalog: opts.catalog,
      realNowIso,
      setError: opts.setError,
      setCapturedPhoto: opts.setCapturedPhoto,
      setNonCan: opts.setNonCan,
      setDraft: opts.setDraft,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return;
    opts.setScanning(null);
    opts.setError(err instanceof Error ? err.message : "Could not process photo");
  }
}

/** Handles photo file ingestion, EXIF validation, and Vision LLM identification. */
export function usePhotoCaptureActions(ctx: {
  readonly catalog: readonly Flavor[];
  readonly setScanning: (v: CaptureSource | null) => void;
  readonly setNonCan: (v: CaptureSource | null) => void;
  readonly setDraft: (v: CheckInDraft | null) => void;
}) {
  const gateway = useCheckInGateway();
  const abortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<UploadedPhotoCapture | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const clearCapture = () => {
    setError(null);
    setCapturedPhoto(null);
  };
  const uploadFile = async (file: File) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    clearCapture();
    await executeUploadAttempt({ ...ctx, file, gateway, controller, setError, setCapturedPhoto });
  };
  const enterManual = () => {
    if (capturedPhoto === null) return;
    ctx.setDraft(buildManualFallbackDraft(capturedPhoto, ctx.catalog, new Date().toISOString()));
    setError(null);
  };
  const skipToManual = () => {
    if (capturedPhoto === null) return;
    abortRef.current?.abort();
    ctx.setScanning(null);
    enterManual();
  };
  return { error, capturedPhoto, clearCapture, uploadFile, enterManual, skipToManual };
}
