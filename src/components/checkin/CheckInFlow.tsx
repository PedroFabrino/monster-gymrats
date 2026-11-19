"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { FLAVORS } from "@/data/flavors";
import { ME_ID } from "@/data/mock-data";
import type { SamplePreset } from "@/data/presets";
import { buildShareOptions, toggleShareOption, type ShareOption } from "@/domain/fanout";
import { addHours } from "@/domain/time";
import { interpretVision } from "@/domain/vision";
import { useAppState } from "@/state/AppStateProvider";
import { useCheckInGateway } from "@/state/CheckInGatewayProvider";
import type { Flavor } from "@/types/domain";
import { CaptureStep, type CaptureSource } from "./CaptureStep";
import { DetailsFields } from "./DetailsFields";
import { IdentifyPanel } from "./IdentifyPanel";
import { ShareStep } from "./ShareStep";
import { inferRetroHours } from "./check-in-payload";
import { canContinue, initialDraft, type CheckInDraft } from "./draft";
import { usePhotoCaptureActions } from "./usePhotoCapture";
import { usePostSubmission } from "./usePostCheckIn";

const SCAN_MS = 1200;
const STEP_TITLES = ["Snap Your Can", "Confirm Flavor", "Share To"] as const;

function StepDots({ step }: { readonly step: number }) {
  return (
    <div className="mb-4 flex gap-1.5" aria-label={`Step ${step + 1} of 3`}>
      {STEP_TITLES.map((t, i) => (
        <span
          key={t}
          className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? "bg-volt" : "bg-hairline"}`}
        />
      ))}
    </div>
  );
}

function FlowFooter(input: {
  readonly draft: CheckInDraft | null;
  readonly options: readonly ShareOption[] | null;
  readonly posting: boolean;
  readonly onContinue: () => void;
  readonly onPost: () => void;
}) {
  if (input.draft === null) return null;
  if (input.options === null) {
    return (
      <button
        type="button"
        className="btn-primary w-full"
        disabled={!canContinue(input.draft)}
        onClick={input.onContinue}
      >
        Continue
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn-primary w-full"
      disabled={input.posting}
      onClick={input.onPost}
    >
      {input.posting ? "Posting..." : "Post Check-In"}
    </button>
  );
}

function useCatalogList(): readonly Flavor[] {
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
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
      });
    return () => controller.abort();
  }, [gateway]);

  return catalog;
}

function usePresetScan(opts: {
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

function shareOptionsFor(draft: CheckInDraft, state: ReturnType<typeof useAppState>["state"]) {
  const consumedAt = addHours(state.nowIso, -draft.retroHours);
  return buildShareOptions(
    { memberId: ME_ID, brand: draft.brand, consumedAt },
    state.clubs,
    state.challenges,
  );
}

function buildFlowHandlers(ctx: {
  readonly state: ReturnType<typeof useAppState>["state"];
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
}) {
  return {
    goShare: () => {
      if (ctx.draft === null) return;
      ctx.submit.clearPostError();
      ctx.setOptions(shareOptionsFor(ctx.draft, ctx.state));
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

function useCheckInController(onClose: () => void) {
  const { state } = useAppState();
  const catalog = useCatalogList();
  const [scanning, setScanning] = useState<CaptureSource | null>(null);
  const [nonCan, setNonCan] = useState<CaptureSource | null>(null);
  const [draft, setDraft] = useState<CheckInDraft | null>(null);
  const [options, setOptions] = useState<readonly ShareOption[] | null>(null);

  usePresetScan({ scanning, catalog, setScanning, setNonCan, setDraft });
  const capture = usePhotoCaptureActions({ catalog, setScanning, setNonCan, setDraft });
  const submit = usePostSubmission({ draft, options, onClose });
  const handlers = buildFlowHandlers({
    state,
    catalog,
    nonCan,
    draft,
    options,
    capture,
    submit,
    setScanning,
    setNonCan,
    setDraft,
    setOptions,
  });

  return {
    catalog,
    scanning,
    nonCan,
    draft,
    setDraft,
    options,
    setOptions,
    submit,
    capture,
    ...handlers,
  };
}

function ShareStepWithError(input: {
  readonly options: readonly ShareOption[];
  readonly postError: string | null;
  readonly onToggle: (key: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {input.postError !== null && (
        <p className="rounded-xl border border-status-dispute/40 bg-status-dispute/10 p-3 text-xs text-status-dispute">
          {input.postError}
        </p>
      )}
      <ShareStep options={input.options} onToggle={input.onToggle} />
    </div>
  );
}

function CheckInBody({
  ctrl,
  step,
}: {
  readonly ctrl: ReturnType<typeof useCheckInController>;
  readonly step: number;
}) {
  if (step === 0) {
    return (
      <CaptureStep
        scanning={ctrl.scanning}
        nonCan={ctrl.nonCan}
        error={ctrl.capture.error}
        onUploadFile={(file) => void ctrl.capture.uploadFile(file)}
        onManualFallback={ctrl.capture.capturedPhoto === null ? null : ctrl.capture.enterManual}
        onPick={ctrl.pickPreset}
        onRetake={ctrl.retake}
        onPostAnyway={ctrl.postAnyway}
      />
    );
  }
  if (step === 1 && ctrl.draft !== null) {
    return (
      <div className="flex flex-col gap-5">
        <IdentifyPanel draft={ctrl.draft} catalog={ctrl.catalog} onChange={ctrl.setDraft} />
        <DetailsFields draft={ctrl.draft} onChange={ctrl.setDraft} />
      </div>
    );
  }
  return ctrl.options === null ? null : (
    <ShareStepWithError
      options={ctrl.options}
      postError={ctrl.submit.postError}
      onToggle={ctrl.toggleShare}
    />
  );
}

export function CheckInFlow({ onClose }: { readonly onClose: () => void }) {
  const ctrl = useCheckInController(onClose);
  const step = ctrl.options !== null ? 2 : ctrl.draft !== null ? 1 : 0;
  const footer =
    ctrl.draft === null ? undefined : (
      <FlowFooter
        draft={ctrl.draft}
        options={ctrl.options}
        posting={ctrl.submit.posting}
        onContinue={ctrl.goShare}
        onPost={() => void ctrl.submit.post()}
      />
    );
  return (
    <Sheet
      title={STEP_TITLES[step] ?? "Check-In"}
      subtitle={`Step ${step + 1} of 3`}
      onClose={onClose}
      footer={footer}
      tall
    >
      <StepDots step={step} />
      {step > 0 && (
        <button
          type="button"
          onClick={() => (ctrl.options !== null ? ctrl.setOptions(null) : ctrl.setDraft(null))}
          className="mb-3 flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
      )}
      <CheckInBody ctrl={ctrl} step={step} />
    </Sheet>
  );
}
