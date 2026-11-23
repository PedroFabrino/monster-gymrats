import { describe, expect, it } from "vitest";
import type { NotificationTableStore } from "./notification-store";
import { SupabaseNotificationRepository } from "./notification-repository";

function createFakeStore(overrides: Partial<NotificationTableStore> = {}): NotificationTableStore {
  return {
    listNotificationRows: async () => ({
      data: [
        {
          id: "n-1",
          member_id: "m-1",
          kind: "dispute",
          title: "Call BS",
          body: "Bia called BS",
          url: "/clubs/night-shift",
          dedupe_key: null,
          read: false,
          posted_at: "2026-11-20T12:00:00.000Z",
        },
      ],
      error: null,
    }),
    findPreferenceRow: async () => ({ data: null, error: null }),
    upsertPreferenceRow: async (_memberId, prefs) => ({ data: prefs, error: null }),
    listSubscriptionRows: async () => ({ data: [], error: null }),
    upsertSubscriptionRow: async (input) => ({
      data: {
        id: input.id,
        member_id: input.memberId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth_secret: input.auth,
        user_agent: input.userAgent,
        created_at: input.nowIso,
        updated_at: input.nowIso,
      },
      error: null,
    }),
    deleteOwnSubscriptionRow: async () => ({ data: [{ id: "s-1" }], error: null }),
    deleteSubscriptionByEndpointRow: async () => ({ data: [], error: null }),
    markNotificationRowsRead: async () => ({ data: [{ id: "n-1" }], error: null }),
    listAdminPreferenceRows: async () => ({
      data: [
        {
          member_id: "m-2",
          check_in: true,
          dispute: false,
          reaction: true,
          mention: true,
          recap: true,
        },
      ],
      error: null,
    }),
    listAdminSubscriptionRows: async () => ({
      data: [
        {
          id: "s-2",
          member_id: "m-2",
          endpoint: "https://push.test/m2",
          p256dh: "A".repeat(40),
          auth_secret: "B".repeat(16),
          user_agent: null,
          created_at: "2026-11-20T00:00:00.000Z",
          updated_at: "2026-11-20T00:00:00.000Z",
        },
      ],
      error: null,
    }),
    insertDedupedNotificationRows: async (items) => ({
      data: items.map((i) => ({
        id: i.id,
        member_id: i.memberId,
        kind: i.kind,
        title: i.title,
        body: i.body,
        url: i.url,
        dedupe_key: i.dedupeKey,
        read: false,
        posted_at: i.postedAt,
      })),
      error: null,
    }),
    insertStandardNotificationRows: async () => ({ data: [], error: null }),
    ...overrides,
  };
}

describe("SupabaseNotificationRepository", () => {
  it("maps notifications, default preferences, delivery targets, and deduped inserts", async () => {
    const repo = new SupabaseNotificationRepository(createFakeStore());
    const list = await repo.listForMember("m-1");
    expect(list[0]?.kind).toBe("dispute");
    expect(await repo.getPreferences("m-1")).toEqual({
      check_in: true,
      dispute: true,
      reaction: true,
      mention: true,
      recap: true,
    });

    const targets = await repo.listDeliveryTargets(["m-2", "m-3"]);
    expect(targets[0]?.prefs.dispute).toBe(false);
    expect(targets[0]?.subscriptions).toHaveLength(1);
    expect(targets[1]?.prefs.dispute).toBe(true);
    expect(targets[1]?.subscriptions).toEqual([]);

    const inserted = await repo.insertNotifications([
      {
        id: "n-2",
        memberId: "m-2",
        kind: "recap",
        title: "Recap",
        body: "Done",
        url: "/challenges?recap=c1",
        dedupeKey: "k1",
        postedAt: "2026-11-20T12:00:00.000Z",
      },
    ]);
    expect(inserted).toHaveLength(1);
    expect(await repo.markRead("m-1")).toBe(1);
    expect(await repo.deleteSubscription("m-1", "https://push.test/m1")).toBe(true);
  });

  it("throws descriptive errors when the underlying store returns an error", async () => {
    const repo = new SupabaseNotificationRepository(
      createFakeStore({
        listNotificationRows: async () => ({ data: null, error: { message: "RLS denied" } }),
      }),
    );
    await expect(repo.listForMember("m-1")).rejects.toThrow(
      "Failed to list notifications: RLS denied",
    );
  });
});
