import { describe, expect, it } from "vitest";
import { NotificationService } from "@/application/notification-service";
import {
  FakeAuthGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import { FakeNotificationRepository, FakePushGateway } from "@/application/test-notification-fake";
import {
  NotificationsInboxSuccessSchema,
  NotificationPrefsSuccessSchema,
  PushSubscriptionSuccessSchema,
} from "@/infrastructure/notification-api-schemas";
import { handleGetNotifications, handleMarkNotificationsRead } from "./handlers";
import { handleUpdateNotificationPrefs } from "./preferences/handlers";
import { handleSubscribePush, handleUnsubscribePush } from "./push-subscriptions/handlers";

const NOW = "2026-11-20T18:00:00.000Z";

function createHarness() {
  const repo = new FakeNotificationRepository();
  const pushGateway = new FakePushGateway();
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const authed = new NotificationService({
    auth: new FakeAuthGateway(SAMPLE_AUTH_USER),
    notifications: repo,
    pushGateway,
    clock,
    ids,
  });
  const anon = new NotificationService({
    auth: new FakeAuthGateway(null),
    notifications: repo,
    pushGateway,
    clock,
    ids,
  });
  return { authed, anon, repo };
}

describe("Notification API route handlers", () => {
  it("subscribes/unsubscribes Web Push, updates preferences, and marks inbox read", async () => {
    const { authed, repo } = createHarness();
    await repo.insertNotifications([
      {
        id: "00000000-0000-4000-8000-000000000001",
        memberId: SAMPLE_AUTH_USER.id,
        kind: "dispute",
        title: "Call BS",
        body: "Bia called BS",
        url: "/clubs/night-shift",
        dedupeKey: null,
        postedAt: NOW,
      },
    ]);

    const subRes = await handleSubscribePush(
      new Request("https://app.test/api/notifications/push-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: "https://push.test/device-1",
          keys: { p256dh: "A".repeat(40), auth: "B".repeat(16) },
        }),
      }),
      authed,
    );
    expect(subRes.status).toBe(201);
    expect(PushSubscriptionSuccessSchema.parse(await subRes.json()).subscribed).toBe(true);

    const prefRes = await handleUpdateNotificationPrefs(
      new Request("https://app.test/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ check_in: false, recap: false }),
      }),
      authed,
    );
    expect(prefRes.status).toBe(200);
    const prefsBody = NotificationPrefsSuccessSchema.parse(await prefRes.json());
    expect(prefsBody.prefs.check_in).toBe(false);
    expect(prefsBody.prefs.recap).toBe(false);

    const inboxRes = await handleGetNotifications(authed);
    expect(inboxRes.status).toBe(200);
    const inbox = NotificationsInboxSuccessSchema.parse(await inboxRes.json());
    expect(inbox.unreadCount).toBe(1);
    expect(inbox.pushSubscriptionCount).toBe(1);

    const readRes = await handleMarkNotificationsRead(
      new Request("https://app.test/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ["00000000-0000-4000-8000-000000000001"] }),
      }),
      authed,
    );
    expect(readRes.status).toBe(200);
    expect(
      (
        await NotificationsInboxSuccessSchema.parseAsync(
          await (await handleGetNotifications(authed)).json(),
        )
      ).unreadCount,
    ).toBe(0);

    const unsubRes = await handleUnsubscribePush(
      new Request("https://app.test/api/notifications/push-subscriptions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: "https://push.test/device-1" }),
      }),
      authed,
    );
    expect(unsubRes.status).toBe(200);
    expect(PushSubscriptionSuccessSchema.parse(await unsubRes.json()).subscribed).toBe(false);
  });

  it("enforces 400 validation, 401 authentication, and 503 unconfigured checks", async () => {
    const { authed, anon } = createHarness();
    expect((await handleGetNotifications(null)).status).toBe(503);
    expect((await handleGetNotifications(anon)).status).toBe(401);

    expect(
      (
        await handleUpdateNotificationPrefs(
          new Request("https://app.test/api/notifications/preferences", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ check_in: false }),
          }),
          anon,
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await handleSubscribePush(
          new Request("https://app.test/api/notifications/push-subscriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: "https://push.test/d",
              keys: { p256dh: "A".repeat(40), auth: "B".repeat(16) },
            }),
          }),
          anon,
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await handleUnsubscribePush(
          new Request("https://app.test/api/notifications/push-subscriptions", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: "https://push.test/d" }),
          }),
          anon,
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await handleMarkNotificationsRead(
          new Request("https://app.test/api/notifications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: "{not-json",
          }),
          authed,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handleMarkNotificationsRead(
          new Request("https://app.test/api/notifications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: ["not-a-uuid"] }),
          }),
          authed,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handleMarkNotificationsRead(
          new Request("https://app.test/api/notifications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [] }),
          }),
          authed,
        )
      ).status,
    ).toBe(400);

    const badPref = await handleUpdateNotificationPrefs(
      new Request("https://app.test/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      authed,
    );
    expect(badPref.status).toBe(400);

    const badPush = await handleSubscribePush(
      new Request("https://app.test/api/notifications/push-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: "http://insecure.example/push",
          keys: { p256dh: "short", auth: "short" },
        }),
      }),
      authed,
    );
    expect(badPush.status).toBe(400);
  });
});
