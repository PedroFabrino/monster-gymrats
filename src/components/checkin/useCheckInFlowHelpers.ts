"use client";

import { useEffect, useState } from "react";
import { FLAVORS } from "@/data/flavors";
import type { SamplePreset } from "@/data/presets";
import { buildShareOptions, toggleShareOption, type ShareOption } from "@/domain/fanout";
import { addHours } from "@/domain/time";
import { interpretVision } from "@/domain/vision";
import type { AppState } from "@/state/app-state";
import { useCheckInGateway } from "@/state/CheckInGatewayProvider";
import type { Challenge, Club, Flavor } from "@/types/domain";
import type { CaptureSource } from "./CaptureStep";
import { inferRetroHours } from "./check-in-payload";
import { initialDraft, type CheckInDraft } from "./draft";
import type { usePhotoCaptureActions } from "./usePhotoCapture";
import type { usePostSubmission } from "./usePostCheckIn";

const SCAN_MS = 1200;

export function useCatalogList(): readonly Flavor[] {
  const gateway = useCheckInGateway();
  const [catalog, setCatalog] = useState<readonly Flavor[]>(FLAVORS);

  useEffect(() => {
    const controller = new AbortController();
    void gateway
      .listCatalog(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res.ok && res.flavors.length > 0) {
          setCatalog(res.flavors);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setCatalog(FLAVORS);
      });
    return () => controller.abort();
  }, [gateway]);

  return catalog;
}

export function usePresetScan(opts: {
  readonly scanning: CaptureSource | null;
  readonly catalog: readonly Flavor[];
  readonly setScanning: (v: CaptureSource | null) => void;
  readonly setNonCan: (v: CaptureSource | null) => void;
  readonly setDraft: (v: CheckInDraft | null) => void;
}) {
  const { scanning, catalog, setScanning, setNonCan, setDraft } = opts;
  useEffect(() => {
    if (scanning === null || scanning.previewUrl !== null) return undefined;
    const timer = window.setTimeout(() => {
      const result = interpretVision(scanning.preset.visionResponse, catalog);
      if (result.kind === "non_can") setNonCan(scanning);
      else setDraft(initialDraft({ preset: scanning.preset, result, catalog, unverified: false }));
      setScanning(null);
    }, SCAN_MS);
    return () => window.clearTimeout(timer);
  }, [scanning, catalog, setScanning, setNonCan, setDraft]);
}

function unverifiedDraftFrom(
  source: CaptureSource,
  catalog: readonly Flavor[],
  capture: ReturnType<typeof usePhotoCaptureActions>,
) {
  const photo = capture.capturedPhoto;
  return initialDraft({
    preset: source.preset,
    result: { kind: "non_can" },
    catalog,
    unverified: true,
    uploadedPhoto: photo,
    retroHours:
      photo === null ? 0 : inferRetroHours(photo.exifCapturedAt, new Date().toISOString()),
  });
}

interface FlowHandlersCtx {
  readonly state: AppState;
  readonly configured: boolean;
  readonly memberId: string;
  readonly clubs: readonly Club[];
  readonly challenges: readonly Challenge[];
  readonly catalog: readonly Flavor[];
  readonly nonCan: CaptureSource | null;
  readonly draft: CheckInDraft | null;
  readonly options: readonly ShareOption[] | null;
  readonly capture: ReturnType<typeof usePhotoCaptureActions>;
  readonly submit: ReturnType<typeof usePostSubmission>;
  readonly setScanning: (v: CaptureSource | null) => void;
  readonly setNonCan: (v: CaptureSource | null) => void;
  readonly setDraft: (v: CheckInDraft | null) => void;
  readonly setOptions: (v: readonly ShareOption[] | null) => void;
}

export function buildFlowHandlers(ctx: FlowHandlersCtx) {
  return {
    goShare: () => {
      if (ctx.draft === null) return;
      ctx.submit.clearPostError();
      const baseNow = ctx.configured ? new Date().toISOString() : ctx.state.nowIso;
      const consumedAt = addHours(baseNow, -ctx.draft.retroHours);
      ctx.setOptions(
        buildShareOptions(
          {
            memberId: ctx.memberId,
            brand: ctx.draft.brand,
            consumedAt,
            unverified: ctx.draft.unverified,
          },
          ctx.clubs,
          ctx.challenges,
        ),
      );
    },
    pickPreset: (preset: SamplePreset) => {
      ctx.capture.clearCapture();
      ctx.setScanning({ preset, previewUrl: null });
    },
    retake: () => {
      ctx.capture.clearCapture();
      ctx.setNonCan(null);
    },
    postAnyway: () => {
      if (ctx.nonCan !== null) {
        ctx.setDraft(unverifiedDraftFrom(ctx.nonCan, ctx.catalog, ctx.capture));
      }
      ctx.setNonCan(null);
    },
    toggleShare: (key: string) => {
      if (ctx.options !== null) ctx.setOptions(toggleShareOption(ctx.options, key));
    },
  };
}
