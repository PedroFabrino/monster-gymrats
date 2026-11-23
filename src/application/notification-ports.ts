import type {
  NotificationEvent,
  NotificationRecord,
  NotificationsInboxView,
  PushPayload,
  PushSubscriptionRecord,
} from "@/domain/notifications";
import type { ChallengeRecapCard } from "@/domain/challenge-recap";
import type { WrappedPeriod, WrappedRecapCard, WrappedScope } from "@/domain/recap";
import type { NotificationKind, NotificationPrefs } from "@/types/domain";

export type PushDeliveryResult =
  | { readonly ok: true; readonly status: number }
  | {
      readonly ok: false;
      readonly status: number | null;
      readonly gone: boolean;
      readonly message: string;
    };

export interface PushGateway {
  isConfigured(): boolean;
  getPublicKey(): string | null;
  sendPush(input: {
    readonly subscription: PushSubscriptionRecord;
    readonly payload: PushPayload;
  }): Promise<PushDeliveryResult>;
}

export interface NotificationDeliveryTarget {
  readonly memberId: string;
  readonly prefs: NotificationPrefs;
  readonly subscriptions: readonly PushSubscriptionRecord[];
}

export interface NewNotificationInput {
  readonly id: string;
  readonly memberId: string;
  readonly kind: NotificationKind;
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly dedupeKey: string | null;
  readonly postedAt: string;
}

export interface NotificationRepository {
  listForMember(memberId: string, limit?: number): Promise<readonly NotificationRecord[]>;
  getPreferences(memberId: string): Promise<NotificationPrefs>;
  savePreferences(memberId: string, prefs: NotificationPrefs): Promise<NotificationPrefs>;
  listSubscriptions(memberId: string): Promise<readonly PushSubscriptionRecord[]>;
  upsertSubscription(input: {
    readonly id: string;
    readonly memberId: string;
    readonly endpoint: string;
    readonly p256dh: string;
    readonly auth: string;
    readonly userAgent: string | null;
    readonly nowIso: string;
  }): Promise<PushSubscriptionRecord>;
  deleteSubscription(memberId: string, endpoint: string): Promise<boolean>;
  deleteSubscriptionByEndpoint(endpoint: string): Promise<void>;
  markRead(memberId: string, ids?: readonly string[]): Promise<number>;
  listDeliveryTargets(memberIds: readonly string[]): Promise<readonly NotificationDeliveryTarget[]>;
  insertNotifications(
    items: readonly NewNotificationInput[],
  ): Promise<readonly NotificationRecord[]>;
}

export interface NotificationDispatchSummary {
  readonly eligibleRecipients: number;
  readonly insertedCount: number;
  readonly pushedCount: number;
  readonly prunedCount: number;
  readonly failedCount: number;
}

export interface NotificationDispatcher {
  dispatchEvent(event: NotificationEvent): Promise<NotificationDispatchSummary>;
}

export type NotificationsInboxOutcome =
  | { readonly ok: true; readonly inbox: NotificationsInboxView }
  | { readonly ok: false; readonly message: string };

export type NotificationPrefsOutcome =
  | { readonly ok: true; readonly prefs: NotificationPrefs }
  | { readonly ok: false; readonly message: string };

export type PushSubscriptionOutcome =
  | { readonly ok: true; readonly subscribed: boolean }
  | { readonly ok: false; readonly message: string };

export interface BrowserNotificationGateway {
  getInbox(signal?: AbortSignal): Promise<NotificationsInboxOutcome>;
  markRead(
    ids?: readonly string[],
    signal?: AbortSignal,
  ): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>;
  updatePreferences(
    patch: Partial<NotificationPrefs>,
    signal?: AbortSignal,
  ): Promise<NotificationPrefsOutcome>;
  subscribePush(
    input: {
      readonly endpoint: string;
      readonly keys: { readonly p256dh: string; readonly auth: string };
      readonly userAgent?: string | null;
    },
    signal?: AbortSignal,
  ): Promise<PushSubscriptionOutcome>;
  unsubscribePush(endpoint: string, signal?: AbortSignal): Promise<PushSubscriptionOutcome>;
  subscribeMemberNotifications(memberId: string, onChange: () => void): () => void;
}

export type WrappedRecapOutcome =
  | { readonly ok: true; readonly recap: WrappedRecapCard }
  | { readonly ok: false; readonly message: string };

export type ChallengeRecapOutcome =
  | { readonly ok: true; readonly recap: ChallengeRecapCard }
  | { readonly ok: false; readonly message: string };

export interface BrowserRecapGateway {
  getWrappedRecap(
    query: {
      readonly scope: WrappedScope;
      readonly period: WrappedPeriod;
      readonly clubId?: string | null;
    },
    signal?: AbortSignal,
  ): Promise<WrappedRecapOutcome>;
  getChallengeRecap(challengeId: string, signal?: AbortSignal): Promise<ChallengeRecapOutcome>;
  dispatchChallengeRecap(challengeId: string, signal?: AbortSignal): Promise<ChallengeRecapOutcome>;
}
