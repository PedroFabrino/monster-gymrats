"use client";

import { Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { BrowserChallengeGateway } from "@/application/ports";
import type { Challenge, Club } from "@/types/domain";
import type { ClubVsClubMode } from "@/domain/scoring";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { Sheet } from "@/components/ui/Sheet";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useChallengeGateway, useChallengeInvalidation } from "@/state/ClubGatewayProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useNowIso } from "@/state/hooks";
import { useChallengeDetail } from "@/state/useChallenges";
import { useClubsList } from "@/state/useClubs";
import { useUi } from "@/state/UiProvider";
import { buildSheetTitle } from "./challenge-sheet-title";
import { ChallengeDetailBody, ChallengeLoadingPreview } from "./ChallengeDetailParts";
import { useChallengeCompletionDispatch } from "./useChallengeCompletionDispatch";

type View = "individual" | ClubVsClubMode;

function JoinChallengeButton(input: {
  readonly joined: boolean;
  readonly busy: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={input.busy}
      onClick={input.onToggle}
      className={input.joined ? "btn-ghost w-full" : "btn-primary w-full"}
    >
      {input.busy ? "Updating..." : input.joined ? "Leave Challenge" : "Join Challenge"}
    </button>
  );
}

type EnrollResult =
  | { readonly kind: "ok" }
  | { readonly kind: "aborted" }
  | { readonly kind: "error"; readonly message: string };

async function performRemoteEnrollment(input: {
  readonly challengeId: string;
  readonly clubId?: string;
  readonly enrolled: boolean;
  readonly gateway: BrowserChallengeGateway;
  readonly invalidateChallenges: () => void;
  readonly signal: AbortSignal;
}): Promise<EnrollResult> {
  try {
    const res = await input.gateway.enrollInChallenge(
      input.challengeId,
      { clubId: input.clubId ?? null, enrolled: input.enrolled },
      input.signal,
    );
    if (!res.ok) return { kind: "error", message: res.message };
    input.invalidateChallenges();
    return { kind: "ok" };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return { kind: "aborted" };
    return { kind: "error", message: "Network error while updating enrollment." };
  }
}

function resolveEnrollmentGate(input: {
  readonly configured: boolean;
  readonly status: string;
  readonly clubId?: string | undefined;
}): "local" | "unauthenticated" | "remote" {
  if (!input.configured && input.clubId === undefined) return "local";
  if (input.configured && input.status !== "authenticated") return "unauthenticated";
  return "remote";
}

function useChallengeEnrollmentController(challengeId: string) {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useChallengeGateway();
  const { invalidateChallenges } = useChallengeInvalidation();
  const { showToast } = useUi();
  const abortRef = useRef<AbortController | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runEnrollment = async (opts: { readonly clubId?: string; readonly enrolled: boolean }) => {
    setActionError(null);
    const gate = resolveEnrollmentGate({
      configured: auth.configured,
      status: auth.status,
      clubId: opts.clubId,
    });
    if (gate === "local") return dispatch({ type: "toggle_join_challenge", challengeId });
    if (gate === "unauthenticated") {
      return setActionError("Sign in required to update Challenge enrollment.");
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusyKey(opts.clubId ?? "self");
    const outcome = await performRemoteEnrollment({
      challengeId,
      ...opts,
      gateway,
      invalidateChallenges,
      signal: controller.signal,
    });
    if (outcome.kind === "aborted") return;
    setBusyKey(null);
    if (outcome.kind === "error") return setActionError(outcome.message);
    showToast(opts.enrolled ? "Enrolled in Challenge" : "Left Challenge");
  };

  return { busyKey, actionError, runEnrollment };
}

function useChallengeSheetModel(challengeId: string, preview: Challenge | undefined) {
  const auth = useAuth();
  const nowIso = useNowIso();
  const detailState = useChallengeDetail(challengeId);
  const clubsState = useClubsList();
  const meId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const clubs = clubsState.mode === "ready" ? clubsState.data : [];
  const detail = detailState.mode === "ready" ? detailState.data : null;
  const header = buildSheetTitle({
    mode: detailState.mode,
    challenge: detail?.challenge ?? null,
    preview,
    clubs,
  });
  return {
    nowIso,
    preview,
    detailState,
    detail,
    header,
    meId,
    canEnrollClubs: auth.status === "authenticated",
    myClubIds: new Set(clubs.filter((c) => c.memberIds.includes(meId)).map((c) => c.id)),
    adminClubs: clubs.filter((c) => c.adminIds.includes(meId)),
  };
}

function isDetailInactive(mode: string): boolean {
  return mode === "unauthenticated" || mode === "preview";
}

function ChallengeSheetContent(input: {
  readonly model: ReturnType<typeof useChallengeSheetModel>;
  readonly view: View;
  readonly ctrl: ReturnType<typeof useChallengeEnrollmentController>;
  readonly onView: (v: View) => void;
}) {
  const { model, ctrl } = input;
  if (isDetailInactive(model.detailState.mode)) return null;
  if (model.detailState.mode === "error") {
    return (
      <p role="alert" className="py-8 text-center text-sm text-status-dispute">
        {model.detailState.message}
      </p>
    );
  }
  const loading = model.detailState.mode === "loading";
  return (
    <RevealOnLoad
      loading={loading}
      skeleton={<ChallengeLoadingPreview preview={model.preview} nowIso={model.nowIso} />}
      label="standings"
    >
      {model.detail !== null && (
        <ChallengeDetailBody
          detail={model.detail}
          nowIso={model.nowIso}
          view={input.view}
          meId={model.meId}
          canEnrollClubs={model.canEnrollClubs}
          myClubIds={model.myClubIds}
          adminClubs={model.adminClubs}
          busyClubId={ctrl.busyKey !== "self" ? ctrl.busyKey : null}
          actionError={ctrl.actionError}
          onView={input.onView}
          onToggleClub={(clubId, enrolled) => void ctrl.runEnrollment({ clubId, enrolled })}
        />
      )}
    </RevealOnLoad>
  );
}

function ChallengeSheetFooter(input: {
  readonly joined: boolean;
  readonly busy: boolean;
  readonly onToggle: () => void;
  readonly onRecap: () => void;
}) {
  return (
    <div className="flex gap-2">
      <div className="flex-1">
        <JoinChallengeButton joined={input.joined} busy={input.busy} onToggle={input.onToggle} />
      </div>
      <button type="button" className="btn-ghost shrink-0 px-3" onClick={input.onRecap}>
        <Trophy className="h-4 w-4 text-series-rehab" /> Recap
      </button>
    </div>
  );
}

function shouldDispatchCompletion(
  detail: ReturnType<typeof useChallengeSheetModel>["detail"],
  nowIso: string,
  adminClubs: readonly Club[],
): boolean {
  if (detail === null) return false;
  if (Date.parse(nowIso) < Date.parse(detail.challenge.endsAt)) return false;
  if (detail.challenge.joined) return true;
  return (
    detail.challenge.clubId !== null && adminClubs.some((c) => c.id === detail.challenge.clubId)
  );
}

export function ChallengeDetailSheet({
  challengeId,
  preview,
  onClose,
}: {
  readonly challengeId: string;
  readonly preview?: Challenge | undefined;
  readonly onClose: () => void;
}) {
  const { openSheet } = useUi();
  const [view, setView] = useState<View>("individual");
  const model = useChallengeSheetModel(challengeId, preview);
  const ctrl = useChallengeEnrollmentController(challengeId);
  useChallengeCompletionDispatch({
    challengeId,
    completed: shouldDispatchCompletion(model.detail, model.nowIso, model.adminClubs),
    showErrorToast: false,
  });
  const footer =
    model.detail === null ? undefined : (
      <ChallengeSheetFooter
        joined={model.detail.challenge.joined}
        busy={ctrl.busyKey === "self"}
        onToggle={() => void ctrl.runEnrollment({ enrolled: !model.detail?.challenge.joined })}
        onRecap={() => openSheet({ kind: "challenge_recap", challengeId })}
      />
    );

  return (
    <Sheet
      title={model.header.title}
      subtitle={model.header.subtitle}
      onClose={onClose}
      footer={footer}
      tall
    >
      <ChallengeSheetContent model={model} view={view} ctrl={ctrl} onView={setView} />
    </Sheet>
  );
}
