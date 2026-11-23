import {
  filterEligibleRecipients,
  formatNotificationContent,
  MarkNotificationsReadInputSchema,
  mergeNotificationPrefs,
  SubscribePushInputSchema,
  UnsubscribePushInputSchema,
  UpdateNotificationPrefsInputSchema,
  type NotificationEvent,
  type NotificationsInboxView,
  type PushPayload,
  type PushSubscriptionRecord,
} from "@/domain/notifications";
import type { NotificationPrefs } from "@/types/domain";
import { UnauthorizedError } from "./errors";
import type {
  AuthSessionGateway,
  Clock,
  IdGenerator,
  NewNotificationInput,
  NotificationDeliveryTarget,
  NotificationDispatcher,
  NotificationDispatchSummary,
  NotificationRepository,
  PushGateway,
} from "./ports";
import { parseValidatedInput } from "./validation";

export interface NotificationServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly notifications: NotificationRepository;
  readonly pushGateway: PushGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

function collectEligibleTargets(
  event: NotificationEvent,
  targets: readonly NotificationDeliveryTarget[],
): {
  readonly eligibleIds: readonly string[];
  readonly subsByMember: ReadonlyMap<string, readonly PushSubscriptionRecord[]>;
} {
  const prefsByMember = new Map(targets.map((t) => [t.memberId, t.prefs]));
  const subsByMember = new Map(targets.map((t) => [t.memberId, t.subscriptions]));
  const eligibleIds = filterEligibleRecipients({
    recipientIds: event.recipientIds,
    actorId: event.actorId,
    kind: event.kind,
    prefsByMember,
  });
  return { eligibleIds, subsByMember };
}

function tallyPushOutcomes(
  results: readonly PromiseSettledResult<{ readonly ok: boolean; readonly gone?: boolean }>[],
  subscriptions: readonly PushSubscriptionRecord[],
): {
  readonly pushedCount: number;
  readonly failedCount: number;
  readonly goneEndpoints: readonly string[];
} {
  let pushedCount = 0;
  let failedCount = 0;
  const goneEndpoints: string[] = [];
  for (let i = 0; i < results.length; i += 1) {
    const outcome = results[i];
    const sub = subscriptions[i];
    if (outcome === undefined || outcome.status === "rejected") {
      failedCount += 1;
      continue;
    }
    if (outcome.value.ok) pushedCount += 1;
    else {
      failedCount += 1;
      if (outcome.value.gone === true && sub !== undefined) goneEndpoints.push(sub.endpoint);
    }
  }
  return { pushedCount, failedCount, goneEndpoints };
}

async function deliverPushBatch(input: {
  readonly subscriptions: readonly PushSubscriptionRecord[];
  readonly payload: PushPayload;
  readonly pushGateway: PushGateway;
  readonly repo: NotificationRepository;
}): Promise<{
  readonly pushedCount: number;
  readonly prunedCount: number;
  readonly failedCount: number;
}> {
  if (input.subscriptions.length === 0) {
    return { pushedCount: 0, prunedCount: 0, failedCount: 0 };
  }
  const results = await Promise.allSettled(
    input.subscriptions.map((sub) =>
      input.pushGateway.sendPush({ subscription: sub, payload: input.payload }),
    ),
  );
  const { pushedCount, failedCount, goneEndpoints } = tallyPushOutcomes(
    results,
    input.subscriptions,
  );
  if (goneEndpoints.length > 0) {
    await Promise.allSettled(
      goneEndpoints.map((endpoint) => input.repo.deleteSubscriptionByEndpoint(endpoint)),
    );
  }
  return { pushedCount, prunedCount: goneEndpoints.length, failedCount };
}

function buildNewNotifications(input: {
  readonly eligibleIds: readonly string[];
  readonly event: NotificationEvent;
  readonly ids: IdGenerator;
  readonly nowIso: string;
}): { readonly items: readonly NewNotificationInput[]; readonly payload: PushPayload } {
  const content = formatNotificationContent(input.event);
  const items: readonly NewNotificationInput[] = input.eligibleIds.map((memberId) => ({
    id: input.ids.nextId(),
    memberId,
    kind: input.event.kind,
    title: content.title,
    body: content.body,
    url: content.url,
    dedupeKey: content.dedupeKey,
    postedAt: input.nowIso,
  }));
  return {
    items,
    payload: {
      title: content.title,
      body: content.body,
      url: content.url,
      kind: input.event.kind,
      tag: content.tag,
    },
  };
}

/** Manages per-member notification preferences, Web Push subscriptions, and event fan-out. */
export class NotificationService implements NotificationDispatcher {
  public constructor(private readonly deps: NotificationServiceDeps) {}

  private async requireUserId(): Promise<string> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    return user.id;
  }

  public async getInbox(): Promise<NotificationsInboxView> {
    const userId = await this.requireUserId();
    const [notifications, prefs, subscriptions] = await Promise.all([
      this.deps.notifications.listForMember(userId, 50),
      this.deps.notifications.getPreferences(userId),
      this.deps.notifications.listSubscriptions(userId),
    ]);
    return {
      notifications,
      prefs,
      unreadCount: notifications.filter((n) => !n.read).length,
      pushSubscriptionCount: subscriptions.length,
      pushConfigured: this.deps.pushGateway.isConfigured(),
      vapidPublicKey: this.deps.pushGateway.getPublicKey(),
    };
  }

  public async markRead(rawInput: unknown): Promise<{ readonly updated: number }> {
    const userId = await this.requireUserId();
    const input = parseValidatedInput(
      MarkNotificationsReadInputSchema,
      rawInput ?? {},
      "Invalid mark read payload",
    );
    const updated = await this.deps.notifications.markRead(userId, input.ids);
    return { updated };
  }

  public async updatePreferences(rawInput: unknown): Promise<NotificationPrefs> {
    const userId = await this.requireUserId();
    const patch = parseValidatedInput(
      UpdateNotificationPrefsInputSchema,
      rawInput,
      "Invalid notification preferences update",
    );
    const current = await this.deps.notifications.getPreferences(userId);
    const merged = mergeNotificationPrefs(current, patch);
    return this.deps.notifications.savePreferences(userId, merged);
  }

  public async subscribePush(rawInput: unknown): Promise<PushSubscriptionRecord> {
    const userId = await this.requireUserId();
    const input = parseValidatedInput(
      SubscribePushInputSchema,
      rawInput,
      "Invalid push subscription",
    );
    return this.deps.notifications.upsertSubscription({
      id: this.deps.ids.nextId(),
      memberId: userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: input.userAgent ?? null,
      nowIso: this.deps.clock.nowIso(),
    });
  }

  public async unsubscribePush(rawInput: unknown): Promise<{ readonly deleted: boolean }> {
    const userId = await this.requireUserId();
    const input = parseValidatedInput(
      UnsubscribePushInputSchema,
      rawInput,
      "Invalid push unsubscribe request",
    );
    const deleted = await this.deps.notifications.deleteSubscription(userId, input.endpoint);
    return { deleted };
  }

  public async dispatchEvent(event: NotificationEvent): Promise<NotificationDispatchSummary> {
    const candidateIds = [...new Set(event.recipientIds)].filter((id) => id !== event.actorId);
    if (candidateIds.length === 0) {
      return {
        eligibleRecipients: 0,
        insertedCount: 0,
        pushedCount: 0,
        prunedCount: 0,
        failedCount: 0,
      };
    }
    const targets = await this.deps.notifications.listDeliveryTargets(candidateIds);
    const { eligibleIds, subsByMember } = collectEligibleTargets(event, targets);
    if (eligibleIds.length === 0) {
      return {
        eligibleRecipients: 0,
        insertedCount: 0,
        pushedCount: 0,
        prunedCount: 0,
        failedCount: 0,
      };
    }
    const { items, payload } = buildNewNotifications({
      eligibleIds,
      event,
      ids: this.deps.ids,
      nowIso: this.deps.clock.nowIso(),
    });
    const inserted = await this.deps.notifications.insertNotifications(items);
    const subscriptions = inserted.flatMap((row) => subsByMember.get(row.memberId) ?? []);
    const pushStats = await deliverPushBatch({
      subscriptions,
      payload,
      pushGateway: this.deps.pushGateway,
      repo: this.deps.notifications,
    });
    return { eligibleRecipients: eligibleIds.length, insertedCount: inserted.length, ...pushStats };
  }
}
