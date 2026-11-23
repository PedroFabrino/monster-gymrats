import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BrowserNotificationGateway,
  NotificationPrefsOutcome,
  NotificationsInboxOutcome,
  PushSubscriptionOutcome,
} from "@/application/ports";
import { fetchJsonGet, fetchJsonRequest } from "@/infrastructure/http";
import type { NotificationPrefs } from "@/types/domain";
import {
  NotificationsInboxSuccessSchema,
  NotificationPrefsSuccessSchema,
  PushSubscriptionSuccessSchema,
} from "./notification-api-schemas";
import { createSupabaseBrowserClient } from "./supabase/browser-client";

interface NotificationRealtimeSub {
  unsubscribe(): Promise<void>;
}

async function getInbox(signal?: AbortSignal): Promise<NotificationsInboxOutcome> {
  const res = await fetchJsonGet("/api/notifications", "Failed to load notifications", signal);
  if (!res.ok) return res;
  const parsed = NotificationsInboxSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, inbox: parsed.data }
    : { ok: false, message: "Unexpected notifications response" };
}

async function markRead(
  ids?: readonly string[],
  signal?: AbortSignal,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const res = await fetchJsonRequest("/api/notifications", {
    method: "PATCH",
    body: ids === undefined ? {} : { ids },
    fallbackMessage: "Failed to mark notifications read",
    signal,
  });
  return res.ok ? { ok: true } : res;
}

async function updatePreferences(
  patch: Partial<NotificationPrefs>,
  signal?: AbortSignal,
): Promise<NotificationPrefsOutcome> {
  const res = await fetchJsonRequest("/api/notifications/preferences", {
    method: "PATCH",
    body: patch,
    fallbackMessage: "Failed to update notification settings",
    signal,
  });
  if (!res.ok) return res;
  const parsed = NotificationPrefsSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, prefs: parsed.data.prefs }
    : { ok: false, message: "Unexpected preferences response" };
}

async function subscribePush(
  input: {
    readonly endpoint: string;
    readonly keys: { readonly p256dh: string; readonly auth: string };
    readonly userAgent?: string | null;
  },
  signal?: AbortSignal,
): Promise<PushSubscriptionOutcome> {
  const res = await fetchJsonRequest("/api/notifications/push-subscriptions", {
    method: "POST",
    body: input,
    fallbackMessage: "Failed to enable push notifications",
    signal,
  });
  if (!res.ok) return res;
  const parsed = PushSubscriptionSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, subscribed: parsed.data.subscribed }
    : { ok: false, message: "Unexpected push subscription response" };
}

async function unsubscribePush(
  endpoint: string,
  signal?: AbortSignal,
): Promise<PushSubscriptionOutcome> {
  const res = await fetchJsonRequest("/api/notifications/push-subscriptions", {
    method: "DELETE",
    body: { endpoint },
    fallbackMessage: "Failed to disable push notifications",
    signal,
  });
  if (!res.ok) return res;
  const parsed = PushSubscriptionSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, subscribed: parsed.data.subscribed }
    : { ok: false, message: "Unexpected push unsubscribe response" };
}

function subscribeInboxChannel(
  client: SupabaseClient,
  memberId: string,
  onEvent: () => void,
): NotificationRealtimeSub {
  const channel = client
    .channel(`member-notifications:${memberId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "member_notifications",
        filter: `member_id=eq.${memberId}`,
      },
      onEvent,
    )
    .subscribe();
  return {
    unsubscribe: async () => {
      await client.removeChannel(channel);
    },
  };
}

interface ChannelEntry {
  readonly listeners: Map<symbol, () => void>;
  readonly sub: NotificationRealtimeSub;
}

export interface BrowserNotificationGatewayOptions {
  readonly onRealtimeError?: (error: unknown) => void;
}

function removeMemberListener(input: {
  readonly active: Map<string, ChannelEntry>;
  readonly memberId: string;
  readonly token: symbol;
  readonly onRealtimeError?: ((error: unknown) => void) | undefined;
}): () => void {
  return () => {
    const entry = input.active.get(input.memberId);
    if (entry === undefined) return;
    entry.listeners.delete(input.token);
    if (entry.listeners.size > 0) return;
    input.active.delete(input.memberId);
    void entry.sub.unsubscribe().catch((error: unknown) => {
      input.onRealtimeError?.(error);
    });
  };
}

function createSubscriber(options: BrowserNotificationGatewayOptions = {}) {
  const active = new Map<string, ChannelEntry>();

  return (memberId: string, onChange: () => void): (() => void) => {
    if (memberId.length === 0) return () => {};
    const token = Symbol("notification-listener");
    const existing = active.get(memberId);
    if (existing !== undefined) {
      existing.listeners.set(token, onChange);
      return removeMemberListener({
        active,
        memberId,
        token,
        onRealtimeError: options.onRealtimeError,
      });
    }
    const client = createSupabaseBrowserClient();
    if (client === null) return () => {};
    const listeners = new Map<symbol, () => void>([[token, onChange]]);
    const sub = subscribeInboxChannel(client, memberId, () => {
      for (const listener of [...listeners.values()]) listener();
    });
    active.set(memberId, { listeners, sub });
    return removeMemberListener({
      active,
      memberId,
      token,
      onRealtimeError: options.onRealtimeError,
    });
  };
}

/** Creates the production browser notifications API and Realtime client. */
export function createBrowserNotificationGateway(
  options?: BrowserNotificationGatewayOptions,
): BrowserNotificationGateway {
  return {
    getInbox,
    markRead,
    updatePreferences,
    subscribePush,
    unsubscribePush,
    subscribeMemberNotifications: createSubscriber(options),
  };
}
