import type { Dispatch, SetStateAction } from "react";
import type { BrowserNotificationGateway } from "@/application/ports";
import { ME_ID } from "@/data/mock-data";
import type { NotificationRecord, NotificationsInboxView } from "@/domain/notifications";
import { subscribeBrowserPush, unsubscribeBrowserPush } from "@/infrastructure/browser-push";
import type { NotificationKind } from "@/types/domain";
import type { AppState } from "./app-state";

const PREVIEW_TITLE: Readonly<Record<NotificationKind, string>> = {
  check_in: "New Club Check-In",
  dispute: "Call BS Dispute",
  reaction: "Reactions & Comments",
  mention: "Club Chat @mention",
  recap: "Challenge Recap",
};

/** Builds a preview-mode notification inbox snapshot from local client state. */
export function buildPreviewInbox(state: AppState): NotificationsInboxView {
  const notifications: readonly NotificationRecord[] = state.notifications.map((n) => ({
    id: n.id,
    memberId: ME_ID,
    kind: n.kind,
    title: PREVIEW_TITLE[n.kind],
    body: n.body,
    url: n.kind === "recap" ? "/challenges" : "/clubs",
    dedupeKey: null,
    read: n.read,
    postedAt: n.postedAt,
  }));
  return {
    notifications,
    prefs: state.notificationPrefs,
    unreadCount: notifications.filter((n) => !n.read).length,
    pushSubscriptionCount: 0,
    pushConfigured: false,
    vapidPublicKey: null,
  };
}

export async function performEnablePush(input: {
  readonly configured: boolean;
  readonly status: string;
  readonly vapidPublicKey: string | null;
  readonly gateway: BrowserNotificationGateway;
}): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  if (!input.configured || input.status !== "authenticated") {
    return { ok: false, message: "Sign in first to enable Web Push alerts." };
  }
  if (input.vapidPublicKey === null || input.vapidPublicKey.length === 0) {
    return { ok: false, message: "Server VAPID Web Push keys are not configured yet." };
  }
  const browserSub = await subscribeBrowserPush(input.vapidPublicKey);
  if (!browserSub.ok) return { ok: false, message: browserSub.message };
  const saved = await input.gateway.subscribePush({
    endpoint: browserSub.endpoint,
    keys: browserSub.keys,
    userAgent: typeof navigator === "undefined" ? null : navigator.userAgent.slice(0, 200),
  });
  return saved.ok ? { ok: true } : { ok: false, message: saved.message };
}

export async function performDisablePush(
  status: string,
  gateway: BrowserNotificationGateway,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const removed = await unsubscribeBrowserPush();
  if (!removed.ok) return { ok: false, message: removed.message };
  if (removed.endpoint !== null && status === "authenticated") {
    const res = await gateway.unsubscribePush(removed.endpoint);
    if (!res.ok) return { ok: false, message: res.message };
  }
  return { ok: true };
}

export async function executePushTask(input: {
  readonly task: () => Promise<
    { readonly ok: true } | { readonly ok: false; readonly message: string }
  >;
  readonly setBusy: (busy: boolean) => void;
  readonly setError: (message: string | null) => void;
  readonly invalidateNotifications: () => void;
}): Promise<boolean> {
  input.setError(null);
  input.setBusy(true);
  try {
    const res = await input.task();
    if (!res.ok) {
      input.setError(res.message);
      return false;
    }
    input.invalidateNotifications();
    return true;
  } catch {
    input.setError("Unexpected error updating Web Push.");
    return false;
  } finally {
    input.setBusy(false);
  }
}

async function sendPrefPatch(input: {
  readonly kind: NotificationKind;
  readonly currentValue: boolean;
  readonly signal: AbortSignal;
  readonly gateway: BrowserNotificationGateway;
}): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  try {
    const res = await input.gateway.updatePreferences(
      { [input.kind]: !input.currentValue },
      input.signal,
    );
    return res.ok ? { ok: true } : { ok: false, message: res.message };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, message: "" };
    }
    return { ok: false, message: "Network error saving preference." };
  }
}

export interface PrefToggleRunInput {
  readonly kind: NotificationKind;
  readonly currentValue: boolean;
  readonly aborts: Map<NotificationKind, AbortController>;
  readonly gateway: BrowserNotificationGateway;
  readonly setBusyCount: Dispatch<SetStateAction<number>>;
  readonly setPrefError: (message: string | null) => void;
  readonly invalidateNotifications: () => void;
}

export async function runPrefToggle(input: PrefToggleRunInput): Promise<void> {
  input.aborts.get(input.kind)?.abort();
  const ctrl = new AbortController();
  input.aborts.set(input.kind, ctrl);
  input.setBusyCount((n) => n + 1);
  try {
    const res = await sendPrefPatch({
      kind: input.kind,
      currentValue: input.currentValue,
      signal: ctrl.signal,
      gateway: input.gateway,
    });
    if (ctrl.signal.aborted) return;
    if (res.ok) input.invalidateNotifications();
    else if (res.message.length > 0) input.setPrefError(res.message);
  } finally {
    if (input.aborts.get(input.kind) === ctrl) input.aborts.delete(input.kind);
    input.setBusyCount((n) => Math.max(0, n - 1));
  }
}

export function abortPendingPrefs(aborts: Map<NotificationKind, AbortController>): void {
  for (const ctrl of aborts.values()) ctrl.abort();
  aborts.clear();
}
