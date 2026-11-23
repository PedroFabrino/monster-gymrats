import { z } from "zod";
import type {
  NewNotificationInput,
  NotificationDeliveryTarget,
  NotificationRepository,
} from "@/application/notification-ports";
import {
  DEFAULT_SERVER_NOTIFICATION_PREFS,
  type NotificationRecord,
  type PushSubscriptionRecord,
} from "@/domain/notifications";
import type { NotificationPrefs } from "@/types/domain";
import {
  mapNotificationRows,
  mapPreferenceRow,
  mapPreferenceRowsMap,
  mapSubscriptionRow,
  mapSubscriptionRows,
  type NotificationRowResult,
  type NotificationTableStore,
} from "./notification-store";

function unwrap(result: NotificationRowResult, context: string): unknown {
  if (result.error !== null) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}

/** Supabase-backed repository for notification inbox rows, preferences, and Web Push subscriptions. */
export class SupabaseNotificationRepository implements NotificationRepository {
  public constructor(private readonly store: NotificationTableStore) {}

  public async listForMember(memberId: string, limit = 50): Promise<readonly NotificationRecord[]> {
    const data = unwrap(
      await this.store.listNotificationRows(memberId, limit),
      "Failed to list notifications",
    );
    return mapNotificationRows(data);
  }

  public async getPreferences(memberId: string): Promise<NotificationPrefs> {
    const data = unwrap(
      await this.store.findPreferenceRow(memberId),
      "Failed to load notification preferences",
    );
    return mapPreferenceRow(data);
  }

  public async savePreferences(
    memberId: string,
    prefs: NotificationPrefs,
  ): Promise<NotificationPrefs> {
    const data = unwrap(
      await this.store.upsertPreferenceRow(memberId, prefs),
      "Failed to save notification preferences",
    );
    return mapPreferenceRow(data);
  }

  public async listSubscriptions(memberId: string): Promise<readonly PushSubscriptionRecord[]> {
    const data = unwrap(
      await this.store.listSubscriptionRows(memberId),
      "Failed to list Web Push subscriptions",
    );
    return mapSubscriptionRows(data);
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
    const data = unwrap(
      await this.store.upsertSubscriptionRow(input),
      "Failed to save Web Push subscription",
    );
    return mapSubscriptionRow(data);
  }

  public async deleteSubscription(memberId: string, endpoint: string): Promise<boolean> {
    const data = unwrap(
      await this.store.deleteOwnSubscriptionRow(memberId, endpoint),
      "Failed to delete Web Push subscription",
    );
    return z.array(z.unknown()).parse(data).length > 0;
  }

  public async deleteSubscriptionByEndpoint(endpoint: string): Promise<void> {
    unwrap(
      await this.store.deleteSubscriptionByEndpointRow(endpoint),
      "Failed to prune expired Web Push subscription",
    );
  }

  public async markRead(memberId: string, ids?: readonly string[]): Promise<number> {
    const data = unwrap(
      await this.store.markNotificationRowsRead(memberId, ids),
      "Failed to mark notifications as read",
    );
    return z.array(z.unknown()).parse(data).length;
  }

  public async listDeliveryTargets(
    memberIds: readonly string[],
  ): Promise<readonly NotificationDeliveryTarget[]> {
    if (memberIds.length === 0) return [];
    const [prefsRes, subsRes] = await Promise.all([
      this.store.listAdminPreferenceRows(memberIds),
      this.store.listAdminSubscriptionRows(memberIds),
    ]);
    const prefsMap = mapPreferenceRowsMap(unwrap(prefsRes, "Failed to load delivery preferences"));
    const subs = mapSubscriptionRows(unwrap(subsRes, "Failed to load delivery subscriptions"));
    const subsByMember = new Map<string, PushSubscriptionRecord[]>();
    for (const sub of subs) {
      const list = subsByMember.get(sub.memberId) ?? [];
      list.push(sub);
      subsByMember.set(sub.memberId, list);
    }
    return memberIds.map((memberId) => ({
      memberId,
      prefs: prefsMap.get(memberId) ?? DEFAULT_SERVER_NOTIFICATION_PREFS,
      subscriptions: subsByMember.get(memberId) ?? [],
    }));
  }

  public async insertNotifications(
    items: readonly NewNotificationInput[],
  ): Promise<readonly NotificationRecord[]> {
    if (items.length === 0) return [];
    const deduped = items.filter((item) => item.dedupeKey !== null);
    const standard = items.filter((item) => item.dedupeKey === null);
    const [dedupedRes, standardRes] = await Promise.all([
      deduped.length === 0
        ? { data: [], error: null }
        : this.store.insertDedupedNotificationRows(deduped),
      standard.length === 0
        ? { data: [], error: null }
        : this.store.insertStandardNotificationRows(standard),
    ]);
    return [
      ...mapNotificationRows(unwrap(dedupedRes, "Failed to insert deduped notifications")),
      ...mapNotificationRows(unwrap(standardRes, "Failed to insert notifications")),
    ];
  }
}
