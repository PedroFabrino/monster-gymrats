"use client";

import { useEffect, useRef, useState } from "react";
import type { BrowserCheckInGateway } from "@/application/ports";
import { isWithinRetroWindow } from "@/domain/check-in";
import type { ShareOption } from "@/domain/fanout";
import { findDuplicatePhoto } from "@/domain/image-fingerprint";
import type { AppAction, PostCheckInPayload } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useCheckInGateway } from "@/state/CheckInGatewayProvider";
import {
  useChallengeInvalidation,
  useClubInvalidation,
  useClubTimelineInvalidation,
} from "@/state/ClubGatewayProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useUi } from "@/state/UiProvider";
import {
  applyServerCheckInToPayload,
  buildCheckInPayload,
  buildCreateCheckInApiInput,
} from "./check-in-payload";
import type { CheckInDraft } from "./draft";

async function syncWithServerIfSignedIn(input: {
  readonly draft: CheckInDraft;
  readonly options: readonly ShareOption[];
  readonly payload: PostCheckInPayload;
  readonly realNowIso: string;
  readonly authenticated: boolean;
  readonly gateway: BrowserCheckInGateway;
  readonly signal: AbortSignal;
  readonly setPosting: (busy: boolean) => void;
  readonly setPostError: (message: string | null) => void;
}): Promise<PostCheckInPayload | null> {
  const apiInput = input.authenticated
    ? buildCreateCheckInApiInput(input.draft, input.realNowIso, input.options)
    : null;
  if (apiInput === null) return input.payload;
  input.setPosting(true);
  try {
    const res = await input.gateway.createCheckIn(apiInput, input.signal);
    if (input.signal.aborted) return null;
    if (!res.ok) {
      input.setPostError(res.message);
      return null;
    }
    return applyServerCheckInToPayload(input.payload, res.checkIn, res.shares);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    input.setPostError("Network error while posting Check-In");
    return null;
  } finally {
    input.setPosting(false);
  }
}

interface RunPostCtx {
  readonly draft: CheckInDraft;
  readonly options: readonly ShareOption[];
  readonly state: ReturnType<typeof useAppState>["state"];
  readonly memberId: string;
  readonly authenticated: boolean;
  readonly gateway: BrowserCheckInGateway;
  readonly abortRef: { current: AbortController | null };
  readonly setPosting: (busy: boolean) => void;
  readonly setPostError: (message: string | null) => void;
  readonly dispatch: (action: AppAction) => void;
  readonly invalidateClubs: () => void;
  readonly invalidateTimeline: () => void;
  readonly invalidateChallenges: () => void;
  readonly showToast: (msg: string) => void;
  readonly onClose: () => void;
}

function localValidationError(
  payload: PostCheckInPayload,
  state: ReturnType<typeof useAppState>["state"],
): string | null {
  if (
    payload.fingerprint !== undefined &&
    findDuplicatePhoto(payload.fingerprint, state.uploadedFingerprints) !== null
  ) {
    return "This photo matches an existing Check-In. Snap a fresh can photo.";
  }
  if (!isWithinRetroWindow(payload.checkIn.consumedAt, state.nowIso)) {
    return "Check-In timestamp must be within 24 hours.";
  }
  return null;
}

async function runPostSubmission(ctx: RunPostCtx) {
  ctx.setPostError(null);
  const realNowIso = new Date().toISOString();
  const initial = buildCheckInPayload({
    draft: ctx.draft,
    options: ctx.options,
    seq: ctx.state.seq,
    nowIso: ctx.state.nowIso,
    realNowIso,
    memberId: ctx.memberId,
  });
  const localErr = localValidationError(initial, ctx.state);
  if (localErr !== null) return ctx.setPostError(localErr);
  ctx.abortRef.current?.abort();
  const controller = new AbortController();
  ctx.abortRef.current = controller;
  const synced = await syncWithServerIfSignedIn({
    draft: ctx.draft,
    options: ctx.options,
    payload: initial,
    realNowIso,
    authenticated: ctx.authenticated,
    gateway: ctx.gateway,
    signal: controller.signal,
    setPosting: ctx.setPosting,
    setPostError: ctx.setPostError,
  });
  if (synced === null) return;
  ctx.dispatch({ type: "post_check_in", payload: synced });
  if (ctx.authenticated) {
    ctx.invalidateClubs();
    ctx.invalidateTimeline();
    ctx.invalidateChallenges();
  }
  const count = synced.shares.length;
  ctx.showToast(`Check-In posted to ${count} place${count === 1 ? "" : "s"}`);
  ctx.onClose();
}

function resolvePostMemberId(auth: ReturnType<typeof useAuth>): string {
  return activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
}

/** Coordinates duplicate verification and API/local persistence for Check-In posting. */
export function usePostSubmission(input: {
  readonly draft: CheckInDraft | null;
  readonly options: readonly ShareOption[] | null;
  readonly onClose: () => void;
}) {
  const { state, dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useCheckInGateway();
  const { invalidateClubs } = useClubInvalidation();
  const { invalidateTimeline } = useClubTimelineInvalidation();
  const { invalidateChallenges } = useChallengeInvalidation();
  const { showToast } = useUi();
  const abortRef = useRef<AbortController | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const post = async () => {
    if (input.draft === null || input.options === null) return;
    await runPostSubmission({
      draft: input.draft,
      options: input.options,
      state,
      memberId: resolvePostMemberId(auth),
      authenticated: auth.status === "authenticated",
      gateway,
      abortRef,
      setPosting,
      setPostError,
      dispatch,
      invalidateClubs,
      invalidateTimeline,
      invalidateChallenges,
      showToast,
      onClose: input.onClose,
    });
  };

  return { posting, postError, clearPostError: () => setPostError(null), post };
}
