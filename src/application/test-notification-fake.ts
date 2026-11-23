import {
  DEFAULT_SERVER_NOTIFICATION_PREFS,
  type NotificationRecord,
  type PushPayload,
  type PushSubscriptionRecord,
} from "@/domain/notifications";
import type { NotificationPrefs } from "@/types/domain";
import type {
  NewNotificationInput,
  NotificationDeliveryTarget,
  NotificationRepository,
  PushDeliveryResult,
  PushGateway,
} from "./notification-ports";

/** In-memory PushGateway fake recording delivered payloads and simulating HTTP status codes. */
export class FakePushGateway implements PushGateway {
  public readonly sent: {
    readonly subscription: PushSubscriptionRecord;
    readonly payload: PushPayload;
  }[] = [];
  public readonly goneEndpoints = new Set<string>();
  public readonly failingEndpoints = new Set<string>();
  public configured = true;
  public publicKey: string | null = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg";

  public isConfigured(): boolean {
    return this.configured;
  }

  public getPublicKey(): string | null {
    return this.configured ? this.publicKey : null;
  }

  public async sendPush(input: {
    readonly subscription: PushSubscriptionRecord;
    readonly payload: PushPayload;
  }): Promise<PushDeliveryResult> {
    if (this.goneEndpoints.has(input.subscription.endpoint)) {
      return { ok: false, status: 410, gone: true, message: "Subscription expired" };
    }
    if (this.failingEndpoints.has(input.subscription.endpoint)) {
      return { ok: false, status: 500, gone: false, message: "Push service error" };
    }
    this.sent.push(input);
    return { ok: true, status: 201 };
  }
}

/** In-memory NotificationRepository fake enforcing per-member prefs and dedupe keys. */
export class FakeNotificationRepository implements NotificationRepository {
  public readonly notifications: NotificationRecord[] = [];
  public readonly prefs = new Map<string, NotificationPrefs>();
  public readonly subscriptions: PushSubscriptionRecord[] = [];

  public async listForMember(memberId: string, limit = 50): Promise<readonly NotificationRecord[]> {
    return this.notifications
      .filter((n) => n.memberId === memberId)
      .toSorted((a, b) => b.postedAt.localeCompare(a.postedAt) || b.id.localeCompare(a.id))
      .slice(0, limit);
  }

  public async getPreferences(memberId: string): Promise<NotificationPrefs> {
    return this.prefs.get(memberId) ?? DEFAULT_SERVER_NOTIFICATION_PREFS;
  }

  public async savePreferences(
    memberId: string,
    prefs: NotificationPrefs,
  ): Promise<NotificationPrefs> {
    this.prefs.set(memberId, prefs);
    return prefs;
  }

  public async listSubscriptions(memberId: string): Promise<readonly PushSubscriptionRecord[]> {
    return this.subscriptions.filter((s) => s.memberId === memberId);
  }

  public async upsertSubscription(input: {
    readonly id: string;
    readonly memberId: string;
    readonly endpoint: string;
    readonly p256dh: string;
    readonly auth: string;
    readonly userAgent: string | null;
    readonly nowIso: string;
  }): Promise<PushSubscriptionRecord> {
    const idx = this.subscriptions.findIndex(
      (s) => s.memberId === input.memberId && s.endpoint === input.endpoint,
    );
    const existing = idx >= 0 ? this.subscriptions[idx] : undefined;
    const record: PushSubscriptionRecord = {
      id: existing?.id ?? input.id,
      memberId: input.memberId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent,
      createdAt: existing?.createdAt ?? input.nowIso,
      updatedAt: input.nowIso,
    };
    if (idx >= 0) this.subscriptions[idx] = record;
    else this.subscriptions.push(record);
    return record;
  }

  public async deleteSubscription(memberId: string, endpoint: string): Promise<boolean> {
    const before = this.subscriptions.length;
    const remaining = this.subscriptions.filter(
      (s) => !(s.memberId === memberId && s.endpoint === endpoint),
    );
    this.subscriptions.splice(0, this.subscriptions.length, ...remaining);
    return remaining.length < before;
  }

  public async deleteSubscriptionByEndpoint(endpoint: string): Promise<void> {
    const remaining = this.subscriptions.filter((s) => s.endpoint !== endpoint);
    this.subscriptions.splice(0, this.subscriptions.length, ...remaining);
  }

  public async markRead(memberId: string, ids?: readonly string[]): Promise<number> {
    const targetIds = ids === undefined ? null : new Set(ids);
    let updated = 0;
    for (let i = 0; i < this.notifications.length; i += 1) {
      const row = this.notifications[i];
      if (row === undefined || row.memberId !== memberId || row.read) continue;
      if (targetIds !== null && !targetIds.has(row.id)) continue;
      this.notifications[i] = { ...row, read: true };
      updated += 1;
    }
    return updated;
  }

  public async listDeliveryTargets(
    memberIds: readonly string[],
  ): Promise<readonly NotificationDeliveryTarget[]> {
    return memberIds.map((memberId) => ({
      memberId,
      prefs: this.prefs.get(memberId) ?? DEFAULT_SERVER_NOTIFICATION_PREFS,
      subscriptions: this.subscriptions.filter((s) => s.memberId === memberId),
    }));
  }

  public async insertNotifications(
    items: readonly NewNotificationInput[],
  ): Promise<readonly NotificationRecord[]> {
    const inserted: NotificationRecord[] = [];
    for (const item of items) {
      if (item.dedupeKey !== null) {
        const dup = this.notifications.some(
          (n) => n.memberId === item.memberId && n.dedupeKey === item.dedupeKey,
        );
        if (dup) continue;
      }
      const record: NotificationRecord = {
        id: item.id,
        memberId: item.memberId,
        kind: item.kind,
        title: item.title,
        body: item.body,
        url: item.url,
        dedupeKey: item.dedupeKey,
        read: false,
        postedAt: item.postedAt,
      };
      this.notifications.push(record);
      inserted.push(record);
    }
    return inserted;
  }
}
