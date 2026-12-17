"use client";

import type { BrowserClubTimelineGateway } from "@/application/ports";
import { ME_ID } from "@/data/mock-data";
import { isDisputeActive, isDisputeExpired } from "@/domain/disputes";
import type { CheckInStatus, Dispute, ReactionKind } from "@/types/domain";
import type { AppAction, AppState } from "./app-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import {
  useChallengeInvalidation,
  useClubInvalidation,
  useClubTimelineGateway,
  useClubTimelineInvalidation,
} from "./ClubGatewayProvider";
import { useUi } from "./UiProvider";

interface TimelineActionsDeps {
  readonly state: AppState;
  readonly clubId: string | null;
  readonly configured: boolean;
  readonly gateway: BrowserClubTimelineGateway;
  readonly dispatch: (action: AppAction) => void;
  readonly invalidateTimeline: () => void;
  readonly invalidateClubs: () => void;
  readonly invalidateChallenges: () => void;
  readonly showToast: (msg: string) => void;
}

export function validatePreviewOpenDispute(state: AppState, checkInId: string): string | null {
  const checkIn = state.checkIns.find((c) => c.id === checkInId);
  if (checkIn === undefined) return "Check-In was not found";
  if (checkIn.memberId === ME_ID) return "You cannot dispute your own Check-In";
  if (checkIn.status === "voided") return "Voided Check-Ins cannot be disputed";
  if (checkIn.dispute?.status === "cleared") return "Cleared Check-Ins cannot be re-disputed";
  if (isDisputeActive(checkIn.dispute, state.nowIso)) return "A Dispute is already open";
  return null;
}

function checkOpenVoteWindow(
  dispute: Dispute,
  checkInStatus: string,
  nowIso: string,
): string | null {
  if (dispute.status !== "open" || checkInStatus === "voided") return "Dispute is no longer open";
  if (isDisputeExpired(dispute, nowIso)) return "Dispute voting window has expired";
  if (dispute.voterIds.includes(ME_ID)) return "You already voted on this Dispute";
  return null;
}

export function validatePreviewVoteDispute(state: AppState, checkInId: string): string | null {
  const checkIn = state.checkIns.find((c) => c.id === checkInId);
  if (checkIn === undefined || checkIn.dispute === null) return "Dispute was not found";
  if (checkIn.memberId === ME_ID) return "You cannot vote on your own Check-In";
  return checkOpenVoteWindow(checkIn.dispute, checkIn.status, state.nowIso);
}

export function validatePreviewResolveDispute(
  state: AppState,
  checkInId: string,
  outcome: "cleared" | "voided",
): string | null {
  const checkIn = state.checkIns.find((c) => c.id === checkInId);
  if (checkIn === undefined) return "Check-In was not found";
  if (outcome === "cleared" && checkIn.dispute?.status !== "open") {
    return "Only an open Dispute can be cleared";
  }
  if (outcome === "voided" && checkIn.status === "voided") return "Check-In is already voided";
  return null;
}

export async function executeGatewayMutation<
  T extends { readonly ok: true } | { readonly ok: false; readonly message: string },
>(input: {
  readonly task: () => Promise<T>;
  readonly fallbackError: string;
  readonly onSuccess: (res: Extract<T, { readonly ok: true }>) => void;
  readonly onError: (message: string) => void;
}): Promise<string | null> {
  try {
    const res = await input.task();
    if (!res.ok) {
      input.onError(res.message);
      return res.message;
    }
    input.onSuccess(res as Extract<T, { readonly ok: true }>);
    return null;
  } catch {
    input.onError(input.fallbackError);
    return input.fallbackError;
  }
}

export async function runDisputeGatewayMutation(input: {
  readonly deps: Pick<
    TimelineActionsDeps,
    "clubId" | "invalidateTimeline" | "invalidateClubs" | "invalidateChallenges" | "showToast"
  >;
  readonly call: (
    clubId: string,
  ) => Promise<
    | { readonly ok: true; readonly checkInStatus: CheckInStatus }
    | { readonly ok: false; readonly message: string }
  >;
  readonly alwaysInvalidateMetrics?: boolean;
}): Promise<string | null> {
  if (input.deps.clubId === null) return "Club ID is required";
  const cid = input.deps.clubId;
  return executeGatewayMutation({
    task: () => input.call(cid),
    fallbackError: "Network error updating Dispute",
    onSuccess: (res) => {
      input.deps.invalidateTimeline();
      if (res.checkInStatus === "voided" || input.alwaysInvalidateMetrics) {
        input.deps.invalidateClubs();
        input.deps.invalidateChallenges();
      }
    },
    onError: input.deps.showToast,
  });
}

function failPreviewAction(deps: TimelineActionsDeps, error: string): string {
  deps.showToast(error);
  return error;
}

async function sendChatAction(deps: TimelineActionsDeps, raw: string): Promise<string | null> {
  const body = raw.trim();
  if (body === "" || deps.clubId === null) return null;
  if (!deps.configured) {
    deps.dispatch({ type: "send_chat", clubId: deps.clubId, body });
    return null;
  }
  const cid = deps.clubId;
  return executeGatewayMutation({
    task: () => deps.gateway.sendChatMessage(cid, body),
    fallbackError: "Network error updating Club Timeline",
    onSuccess: deps.invalidateTimeline,
    onError: deps.showToast,
  });
}

async function addCommentAction(
  deps: TimelineActionsDeps,
  checkInId: string,
  raw: string,
): Promise<string | null> {
  const body = raw.trim();
  if (body === "") return null;
  if (!deps.configured) {
    deps.dispatch({ type: "add_comment", checkInId, body });
    return null;
  }
  if (deps.clubId === null) return "Club ID is required";
  const cid = deps.clubId;
  return executeGatewayMutation({
    task: () => deps.gateway.addComment({ clubId: cid, checkInId, body }),
    fallbackError: "Network error updating Club Timeline",
    onSuccess: deps.invalidateTimeline,
    onError: deps.showToast,
  });
}

async function toggleReactionAction(
  deps: TimelineActionsDeps,
  checkInId: string,
  kind: ReactionKind,
): Promise<boolean> {
  if (!deps.configured) {
    deps.dispatch({ type: "toggle_reaction", checkInId, kind });
    return true;
  }
  const cid = deps.clubId;
  if (cid === null) {
    deps.showToast("Club ID is required");
    return false;
  }
  const error = await executeGatewayMutation({
    task: () => deps.gateway.toggleReaction({ clubId: cid, checkInId, kind }),
    fallbackError: "Network error updating Club Timeline",
    onSuccess: deps.invalidateTimeline,
    onError: deps.showToast,
  });
  return error === null;
}

async function openDisputeAction(
  deps: TimelineActionsDeps,
  checkInId: string,
  reason: string,
): Promise<string | null> {
  if (!deps.configured) {
    const err = validatePreviewOpenDispute(deps.state, checkInId);
    if (err !== null) return failPreviewAction(deps, err);
    deps.dispatch({ type: "call_bs", checkInId, reason, clubId: deps.clubId });
    return null;
  }
  return runDisputeGatewayMutation({
    deps,
    call: (clubId) => deps.gateway.openDispute({ clubId, checkInId, reason }),
  });
}

async function voteDisputeAction(
  deps: TimelineActionsDeps,
  checkInId: string,
): Promise<string | null> {
  if (!deps.configured) {
    const err = validatePreviewVoteDispute(deps.state, checkInId);
    if (err !== null) return failPreviewAction(deps, err);
    deps.dispatch({ type: "vote_dispute", checkInId });
    return null;
  }
  return runDisputeGatewayMutation({
    deps,
    call: (clubId) => deps.gateway.voteDispute({ clubId, checkInId }),
  });
}

async function resolveDisputeAction(
  deps: TimelineActionsDeps,
  input: {
    readonly checkInId: string;
    readonly outcome: "cleared" | "voided";
    readonly reason?: string | undefined;
  },
): Promise<string | null> {
  if (!deps.configured) {
    const err = validatePreviewResolveDispute(deps.state, input.checkInId, input.outcome);
    if (err !== null) return failPreviewAction(deps, err);
    deps.dispatch({
      type: "resolve_dispute",
      checkInId: input.checkInId,
      outcome: input.outcome,
      ...(input.reason === undefined ? {} : { reason: input.reason }),
      clubId: deps.clubId,
    });
    return null;
  }
  return runDisputeGatewayMutation({
    deps,
    alwaysInvalidateMetrics: true,
    call: (clubId) =>
      deps.gateway.resolveDispute({
        clubId,
        checkInId: input.checkInId,
        outcome: input.outcome,
        ...(input.reason === undefined ? {} : { reason: input.reason }),
      }),
  });
}

/** Provides interactive chat, reactions, comments, and Call BS Dispute mutations for a Club Timeline. */
export function useClubTimelineActions(clubId: string | null) {
  const { state, dispatch } = useAppState();
  const { configured } = useAuth();
  const gateway = useClubTimelineGateway();
  const { invalidateTimeline } = useClubTimelineInvalidation();
  const { invalidateClubs } = useClubInvalidation();
  const { invalidateChallenges } = useChallengeInvalidation();
  const { showToast } = useUi();
  const deps: TimelineActionsDeps = {
    state,
    clubId,
    configured,
    gateway,
    dispatch,
    invalidateTimeline,
    invalidateClubs,
    invalidateChallenges,
    showToast,
  };
  return {
    sendChat: (raw: string) => sendChatAction(deps, raw),
    toggleReaction: (checkInId: string, kind: ReactionKind) =>
      toggleReactionAction(deps, checkInId, kind),
    addComment: (checkInId: string, raw: string) => addCommentAction(deps, checkInId, raw),
    openDispute: (checkInId: string, reason: string) => openDisputeAction(deps, checkInId, reason),
    voteDispute: (checkInId: string) => voteDisputeAction(deps, checkInId),
    resolveDispute: (checkInId: string, outcome: "cleared" | "voided", reason?: string) =>
      resolveDisputeAction(deps, { checkInId, outcome, reason }),
  };
}
