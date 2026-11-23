"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { BrowserRecapGateway } from "@/application/ports";
import { useAuth } from "@/state/AuthProvider";
import { useRecapGateway } from "@/state/NotificationGatewayProvider";
import { useUi } from "@/state/UiProvider";

async function dispatchCompletionOnce(input: {
  readonly challengeId: string;
  readonly showErrorToast: boolean;
  readonly gateway: BrowserRecapGateway;
  readonly dispatchedFor: MutableRefObject<string | null>;
  readonly dispatchedFlag: { cancelled: boolean };
  readonly signal: AbortSignal;
  readonly showToast: (message: string) => void;
}): Promise<void> {
  try {
    const res = await input.gateway.dispatchChallengeRecap(input.challengeId, input.signal);
    if (input.dispatchedFlag.cancelled || input.signal.aborted) return;
    if (res.ok) input.dispatchedFor.current = input.challengeId;
    else if (input.showErrorToast) {
      input.showToast("Failed to send Challenge completion notification");
    }
  } catch (error: unknown) {
    if (input.dispatchedFlag.cancelled) return;
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (input.showErrorToast) {
      input.showToast("Failed to send Challenge completion notification");
    }
  }
}

/** Triggers idempotent Challenge completion alerts once per Challenge without breaking under StrictMode. */
export function useChallengeCompletionDispatch(input: {
  readonly challengeId: string;
  readonly completed: boolean;
  readonly showErrorToast: boolean;
}): void {
  const auth = useAuth();
  const gateway = useRecapGateway();
  const { showToast } = useUi();
  const dispatchedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!input.completed || !auth.configured || auth.status !== "authenticated") return;
    if (dispatchedFor.current === input.challengeId) return;
    const ctrl = new AbortController();
    const state = { cancelled: false };
    void dispatchCompletionOnce({
      challengeId: input.challengeId,
      showErrorToast: input.showErrorToast,
      gateway,
      dispatchedFor,
      dispatchedFlag: state,
      signal: ctrl.signal,
      showToast,
    });
    return () => {
      state.cancelled = true;
      ctrl.abort();
    };
  }, [
    auth.configured,
    auth.status,
    gateway,
    input.challengeId,
    input.completed,
    input.showErrorToast,
    showToast,
  ]);
}
