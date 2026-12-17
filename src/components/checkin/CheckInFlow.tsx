"use client";

import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import type { ShareOption } from "@/domain/fanout";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberId } from "@/state/clubs-state";
import { useChallengesList } from "@/state/useChallenges";
import { useClubsList } from "@/state/useClubs";
import { CaptureStep, type CaptureSource } from "./CaptureStep";
import { DetailsFields } from "./DetailsFields";
import { IdentifyPanel } from "./IdentifyPanel";
import { ShareStep } from "./ShareStep";
import { canContinue, type CheckInDraft } from "./draft";
import { buildFlowHandlers, useCatalogList, usePresetScan } from "./useCheckInFlowHelpers";
import { usePhotoCaptureActions } from "./usePhotoCapture";
import { usePostSubmission } from "./usePostCheckIn";
import { canSkipScan } from "./upload-workflow";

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

function useActiveShareClubs() {
  const auth = useAuth();
  const clubsState = useClubsList();
  const challengesState = useChallengesList();
  return {
    configured: auth.configured,
    memberId: activeMemberId({
      configured: auth.configured,
      authStatus: auth.status,
      userId: auth.user?.id ?? null,
    }),
    clubs: clubsState.mode === "ready" ? clubsState.data : [],
    challenges: challengesState.mode === "ready" ? challengesState.data : [],
  };
}

function useCheckInDraftState() {
  const [scanning, setScanning] = useState<CaptureSource | null>(null);
  const [nonCan, setNonCan] = useState<CaptureSource | null>(null);
  const [draft, setDraft] = useState<CheckInDraft | null>(null);
  const [options, setOptions] = useState<readonly ShareOption[] | null>(null);
  return { scanning, setScanning, nonCan, setNonCan, draft, setDraft, options, setOptions };
}

function useCheckInController(onClose: () => void) {
  const { state } = useAppState();
  const shareContext = useActiveShareClubs();
  const catalog = useCatalogList();
  const local = useCheckInDraftState();
  usePresetScan({
    scanning: local.scanning,
    catalog,
    setScanning: local.setScanning,
    setNonCan: local.setNonCan,
    setDraft: local.setDraft,
  });
  const capture = usePhotoCaptureActions({
    catalog,
    setScanning: local.setScanning,
    setNonCan: local.setNonCan,
    setDraft: local.setDraft,
  });
  const submit = usePostSubmission({ draft: local.draft, options: local.options, onClose });
  const handlers = buildFlowHandlers({
    state,
    ...shareContext,
    catalog,
    capture,
    submit,
    ...local,
  });
  return { catalog, submit, capture, ...local, ...handlers };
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

function skipScanHandler(ctrl: ReturnType<typeof useCheckInController>): (() => void) | null {
  return canSkipScan(ctrl.scanning, ctrl.capture.capturedPhoto) ? ctrl.capture.skipToManual : null;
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
        onSkipScan={skipScanHandler(ctrl)}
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
