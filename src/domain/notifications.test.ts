import { describe, expect, it } from "vitest";
import {
  DEFAULT_SERVER_NOTIFICATION_PREFS,
  extractMentionTokens,
  filterEligibleRecipients,
  formatNotificationContent,
  MarkNotificationsReadInputSchema,
  mergeNotificationPrefs,
  resolveMentionedMemberIds,
  SubscribePushInputSchema,
  UpdateNotificationPrefsInputSchema,
  urlBase64ToUint8Array,
} from "./notifications";

describe("notification schemas and preference helpers", () => {
  it("validates HTTPS Web Push subscriptions and rejects non-HTTPS, SSRF, or malformed keys", () => {
    const valid = SubscribePushInputSchema.safeParse({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      keys: {
        p256dh:
          "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
      userAgent: "Mozilla/5.0",
    });
    expect(valid.success).toBe(true);

    const ssrfOrMalformed = [
      "http://insecure.example.com/push",
      "https://127.0.0.1/push",
      "https://169.254.169.254/latest",
      "https://[::1]/push",
      "https://user:pass@push.example.com/sub",
      "https://push.example.com:8443/sub",
    ];
    for (const endpoint of ssrfOrMalformed) {
      expect(
        SubscribePushInputSchema.safeParse({
          endpoint,
          keys: { p256dh: "A".repeat(40), auth: "B".repeat(16) },
        }).success,
      ).toBe(false);
    }

    const shortKey = SubscribePushInputSchema.safeParse({
      endpoint: "https://push.example.com/sub",
      keys: { p256dh: "short", auth: "B".repeat(16) },
    });
    expect(shortKey.success).toBe(false);
  });

  it("validates mark-read UUID arrays and requires at least one key for preferences", () => {
    expect(MarkNotificationsReadInputSchema.safeParse({}).success).toBe(true);
    expect(
      MarkNotificationsReadInputSchema.safeParse({
        ids: ["00000000-0000-4000-8000-000000000001"],
      }).success,
    ).toBe(true);
    expect(MarkNotificationsReadInputSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(MarkNotificationsReadInputSchema.safeParse({ ids: ["not-a-uuid"] }).success).toBe(false);

    expect(UpdateNotificationPrefsInputSchema.safeParse({}).success).toBe(false);
    expect(UpdateNotificationPrefsInputSchema.safeParse({ dispute: false }).success).toBe(true);
    expect(mergeNotificationPrefs(DEFAULT_SERVER_NOTIFICATION_PREFS, { recap: false })).toEqual({
      check_in: true,
      dispute: true,
      reaction: true,
      mention: true,
      recap: false,
    });
  });

  it("decodes base64url VAPID public keys to Uint8Array", () => {
    const bytes = urlBase64ToUint8Array("SGVsbG8td29ybGRf");
    expect(bytes.length).toBeGreaterThan(0);
    expect(Array.from(bytes.slice(0, 5))).toEqual([72, 101, 108, 108, 111]);
  });
});

describe("mention extraction and recipient filtering", () => {
  const members = [
    { id: "u-rafa", handle: "rafa", displayName: "Rafa" },
    { id: "u-bia", handle: "bia_ultra", displayName: "Bia Ultra" },
    { id: "u-lucas", handle: "lucas", displayName: "Lucas" },
  ] as const;

  it("extracts and resolves unique mentioned members trimming trailing punctuation", () => {
    const body = "@rafa, @bia_ultra. @lucas! @Rafa? plus @unknown";
    expect(extractMentionTokens(body)).toEqual(["rafa", "bia_ultra", "lucas", "unknown"]);
    expect(resolveMentionedMemberIds(body, members, "u-rafa")).toEqual(["u-bia", "u-lucas"]);
    expect(resolveMentionedMemberIds("@nobody", members, "u-lucas")).toEqual([]);
  });

  it("filters out actor and members who disabled the specific notification category", () => {
    const prefsByMember = new Map([
      ["u-rafa", { ...DEFAULT_SERVER_NOTIFICATION_PREFS, dispute: true }],
      ["u-bia", { ...DEFAULT_SERVER_NOTIFICATION_PREFS, dispute: false }],
      ["u-lucas", { ...DEFAULT_SERVER_NOTIFICATION_PREFS, dispute: true }],
    ]);

    const recipients = filterEligibleRecipients({
      recipientIds: ["u-rafa", "u-bia", "u-lucas", "u-lucas", "u-default"],
      actorId: "u-rafa",
      kind: "dispute",
      prefsByMember,
    });
    expect(recipients).toEqual(["u-lucas", "u-default"]);
  });
});

describe("formatNotificationContent", () => {
  it("formats Check-In, Dispute, Reaction, Mention, and Recap push payloads cleanly", () => {
    const checkIn = formatNotificationContent({
      kind: "check_in",
      checkInId: "ci-1",
      actorId: "u-rafa",
      actorName: "Rafa",
      clubId: "night-shift",
      clubName: "Night Shift",
      flavorName: "Ultra Zero",
      recipientIds: ["u-bia"],
    });
    expect(checkIn.url).toBe("/clubs/night-shift");
    expect(checkIn.body).toContain("Rafa");
    expect(checkIn.body).toContain("Ultra Zero");

    const dispute = formatNotificationContent({
      kind: "dispute",
      phase: "opened",
      checkInId: "ci-1",
      actorId: "u-bia",
      actorName: "Bia",
      clubId: "night-shift",
      clubName: "Night Shift",
      reason: "Store Shelf / Didn't Drink",
      recipientIds: ["u-rafa"],
    });
    expect(dispute.title).toContain("BS");
    expect(dispute.url).toBe("/clubs/night-shift");

    const startedRecap = formatNotificationContent({
      kind: "recap",
      phase: "started",
      actorId: "u-rafa",
      actorName: "Rafa",
      challengeId: "c-ultra",
      challengeName: "Ultra Month",
      clubId: "night-shift",
      recipientIds: ["u-rafa", "u-bia"],
    });
    expect(startedRecap.url).toBe("/challenges?challenge=c-ultra");
    expect(startedRecap.dedupeKey).toBe("challenge-recap:started:c-ultra");

    const recap = formatNotificationContent({
      kind: "recap",
      phase: "completed",
      actorId: null,
      challengeId: "c-ultra",
      challengeName: "Ultra Month",
      clubId: "night-shift",
      winnerName: "Rafa",
      recipientIds: ["u-rafa", "u-bia"],
    });
    expect(recap.url).toBe("/challenges?recap=c-ultra");
    expect(recap.dedupeKey).toBe("challenge-recap:completed:c-ultra");
    expect(recap.body).toContain("Rafa");

    const mention = formatNotificationContent({
      kind: "mention",
      messageId: "msg-1",
      actorId: "u-bia",
      actorName: "Bia",
      clubId: "night-shift",
      clubName: "Night Shift",
      body: "Hey @rafa check the new Ultra drop",
      recipientIds: ["u-rafa"],
    });
    expect(mention.url).toBe("/clubs/night-shift");
    expect(mention.title).toContain("Night Shift");
  });
});
