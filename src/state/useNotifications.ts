"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NotificationsInboxView } from "@/domain/notifications";
import { detectPushSupport, getBrowserPushSubscriptionStatus } from "@/infrastructure/browser-push";
import type { NotificationKind } from "@/types/domain";
import {
  materializeLoadState,
  resolvePersonalGate,
  type AnalyticsLoadState,
} from "./analytics-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import {
  abortPendingPrefs,
  buildPreviewInbox,
  executePushTask,
  performDisablePush,
  performEnablePush,
  runPrefToggle,
} from "./notification-actions";
import { useNotificationGateway, useNotificationInvalidation } from "./NotificationGatewayProvider";
import { useGatewayFetch } from "./useGatewayFetch";

/** Loads the Member's notification inbox, preferences, and Web Push state with Realtime updates. */
export function useNotificationsInbox(): AnalyticsLoadState<NotificationsInboxView> {
  const { state } = useAppState();
  const auth = useAuth();
  const gateway = useNotificationGateway();
  const { notificationRevision, invalidateNotifications } = useNotificationInvalidation();
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: true,
  });
  const resourceKey = `inbox:${auth.user?.id ?? ""}`;
  const requestKey = `${resourceKey}:${notificationRevision}`;
  const fetchFn = useCallback(
    async (signal: AbortSignal) => {
      const res = await gateway.getInbox(signal);
      return res.ok ? { ok: true as const, data: res.inbox } : res;
    },
    [gateway],
  );
  const settled = useGatewayFetch({
    shouldFetch: gate === "fetch",
    resourceKey,
    requestKey,
    fallbackError: "Network error loading notifications",
    fetchFn,
  });
  const memberId = auth.status === "authenticated" ? (auth.user?.id ?? "") : "";
  useEffect(() => {
    if (memberId.length === 0) return undefined;
    return gateway.subscribeMemberNotifications(memberId, invalidateNotifications);
  }, [gateway, memberId, invalidateNotifications]);

  const preview = useMemo(() => buildPreviewInbox(state), [state]);
  if (gate === "preview") return { mode: "ready", data: preview };
  return materializeLoadState({ gate, authError: auth.error, resourceKey, settled });
}

function useDevicePushState() {
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => detectPushSupport().permission,
  );

  useEffect(() => {
    let cancelled = false;
    void getBrowserPushSubscriptionStatus().then((active) => {
      if (!cancelled) setDeviceSubscribed(active);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshPermission = useCallback(() => setPermission(detectPushSupport().permission), []);
  return { deviceSubscribed, setDeviceSubscribed, permission, refreshPermission };
}

function usePushTaskRunner(device: ReturnType<typeof useDevicePushState>) {
  const { invalidateNotifications } = useNotificationInvalidation();
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  const runPushChange = useCallback(
    async (
      nextSubscribed: boolean,
      task: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>,
    ) => {
      const ok = await executePushTask({
        task,
        setBusy: setPushBusy,
        setError: setPushError,
        invalidateNotifications,
      });
      device.refreshPermission();
      if (ok) device.setDeviceSubscribed(nextSubscribed);
      return ok;
    },
    [invalidateNotifications, device],
  );

  return { pushBusy, pushError, runPushChange };
}

function usePushSubscriptionActions({
  configured,
  status,
}: {
  readonly configured: boolean;
  readonly status: string;
}) {
  const gateway = useNotificationGateway();
  const support = useMemo(() => detectPushSupport(), []);
  const device = useDevicePushState();
  const { pushBusy, pushError, runPushChange } = usePushTaskRunner(device);

  const enablePush = useCallback(
    (vapidPublicKey: string | null) =>
      runPushChange(true, () => performEnablePush({ configured, status, vapidPublicKey, gateway })),
    [configured, status, gateway, runPushChange],
  );

  const disablePush = useCallback(
    () => runPushChange(false, () => performDisablePush(status, gateway)),
    [status, gateway, runPushChange],
  );

  return {
    support,
    deviceSubscribed: device.deviceSubscribed,
    permission: device.permission,
    pushBusy,
    pushError,
    enablePush,
    disablePush,
  };
}

function useNotificationPrefToggle(input: {
  readonly configured: boolean;
  readonly status: string;
}) {
  const { dispatch } = useAppState();
  const gateway = useNotificationGateway();
  const { invalidateNotifications } = useNotificationInvalidation();
  const [busyCount, setBusyCount] = useState(0);
  const [prefError, setPrefError] = useState<string | null>(null);
  const abortsRef = useRef<Map<NotificationKind, AbortController>>(new Map());
  useEffect(() => () => abortPendingPrefs(abortsRef.current), []);

  const togglePref = useCallback(
    async (kind: NotificationKind, currentValue: boolean) => {
      setPrefError(null);
      if (!input.configured) return dispatch({ type: "toggle_notification_pref", kind });
      if (input.status !== "authenticated") {
        return setPrefError("Sign in to save notification preferences.");
      }
      await runPrefToggle({
        kind,
        currentValue,
        aborts: abortsRef.current,
        gateway,
        setBusyCount,
        setPrefError,
        invalidateNotifications,
      });
    },
    [input.configured, input.status, dispatch, gateway, invalidateNotifications],
  );

  return { prefBusy: busyCount > 0, prefError, togglePref };
}

/** Provides interactive mark-read, preference toggles, and Web Push subscribe/unsubscribe actions. */
export function useNotificationActions() {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useNotificationGateway();
  const { invalidateNotifications } = useNotificationInvalidation();
  const push = usePushSubscriptionActions({ configured: auth.configured, status: auth.status });
  const prefState = useNotificationPrefToggle({ configured: auth.configured, status: auth.status });

  const markRead = useCallback(
    async (ids?: readonly string[]) => {
      if (!auth.configured) return dispatch({ type: "mark_notifications_read" });
      if (auth.status !== "authenticated") return;
      const res = await gateway.markRead(ids);
      if (res.ok) invalidateNotifications();
    },
    [auth.configured, auth.status, dispatch, gateway, invalidateNotifications],
  );

  return { ...push, ...prefState, markRead };
}
