import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import type { Member, StoredCheckIn } from "@/types/domain";
import {
  AddCheckInCommentInputSchema,
  assembleClubTimeline,
  buildUnlockSystemEvents,
  checkInContextualBadges,
  filterClubTimelineItems,
  groupCommentsForCheckIn,
  groupReactionsForCheckIn,
  SendClubChatInputSchema,
  TimelineFilterSchema,
  ToggleCheckInReactionInputSchema,
} from "./timeline";

const MEMBERS: readonly Member[] = [
  {
    id: "u-1",
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  },
  {
    id: "u-2",
    displayName: "Pedro",
    handle: "pedro",
    avatarColor: "#00D4FF",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "mango-loco",
  },
];

function makeStoredCheckIn(overrides: Partial<StoredCheckIn> = {}): StoredCheckIn {
  return {
    id: "ci-1",
    memberId: "u-1",
    brand: "monster",
    flavorId: "ultra-zero",
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "Gym fuel",
    photoPath: "u-1/ci-1.jpg",
    photoSha256: "a".repeat(64),
    photoPhash: "0".repeat(16),
    exifCapturedAt: null,
    consumedAt: "2026-11-18T10:00:00.000Z",
    postedAt: "2026-11-18T10:05:00.000Z",
    retroactive: false,
    unverified: false,
    offBrand: false,
    status: "verified",
    ...overrides,
  };
}

describe("Club Timeline domain", () => {
  it("validates chat, reaction, comment, and filter inputs", () => {
    expect(TimelineFilterSchema.parse("check_ins")).toBe("check_ins");
    expect(SendClubChatInputSchema.parse({ body: "  Morning can!  " })).toEqual({
      body: "Morning can!",
    });
    expect(SendClubChatInputSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(SendClubChatInputSchema.safeParse({ body: "x".repeat(501) }).success).toBe(false);
    expect(ToggleCheckInReactionInputSchema.parse({ kind: "bolt" })).toEqual({ kind: "bolt" });
    expect(ToggleCheckInReactionInputSchema.safeParse({ kind: "fire" }).success).toBe(false);
    expect(AddCheckInCommentInputSchema.parse({ body: "  Nice choice  " })).toEqual({
      body: "Nice choice",
    });
    expect(AddCheckInCommentInputSchema.safeParse({ body: "" }).success).toBe(false);
  });

  it("interleaves Check-Ins, chat messages, unlock events chronologically and supports filter modes", () => {
    const ci1 = makeStoredCheckIn({ id: "ci-1", postedAt: "2026-11-18T10:05:00.000Z" });
    const ci2 = makeStoredCheckIn({
      id: "ci-2",
      memberId: "u-2",
      brand: "redbull",
      flavorId: "redbull-original",
      offBrand: true,
      postedAt: "2026-11-18T12:00:00.000Z",
      consumedAt: "2026-11-18T11:55:00.000Z",
    });
    const view = assembleClubTimeline({
      clubId: "club-1",
      members: MEMBERS,
      flavors: FLAVORS,
      checkIns: [ci2, ci1],
      messages: [
        {
          id: "msg-1",
          clubId: "club-1",
          memberId: "u-2",
          body: "Who is hitting leg day?",
          postedAt: "2026-11-18T11:00:00.000Z",
        },
      ],
      reactions: [{ checkInId: "ci-1", memberId: "u-2", kind: "bolt" }],
      comments: [
        {
          id: "cm-1",
          checkInId: "ci-1",
          memberId: "u-2",
          body: "Cold!",
          postedAt: "2026-11-18T10:10:00.000Z",
        },
      ],
      signedPhotoUrls: new Map([["u-1/ci-1.jpg", "https://cdn.example/ci-1.jpg"]]),
    });

    expect(view.items.map((item) => item.kind)).toEqual(["check_in", "system", "chat", "check_in"]);
    const firstItem = view.items[0];
    expect(firstItem?.kind).toBe("check_in");
    if (firstItem?.kind === "check_in") {
      expect(firstItem.checkIn.photoUrl).toBe("https://cdn.example/ci-1.jpg");
      expect(firstItem.checkIn.reactions.bolt).toEqual(["u-2"]);
      expect(firstItem.checkIn.comments).toHaveLength(1);
      expect(firstItem.checkIn.dispute).toBeNull();
    }

    const onlyCheckIns = filterClubTimelineItems(view.items, "check_ins");
    expect(onlyCheckIns.map((i) => i.id)).toEqual(["ci-1", "ci-2"]);

    const mediaGallery = filterClubTimelineItems(view.items, "media");
    expect(mediaGallery.map((i) => i.id)).toEqual(["ci-2", "ci-1"]);
  });

  it("groups reactions/comments cleanly and generates unlock events only for first canonical Monster", () => {
    const reactions = groupReactionsForCheckIn(
      [
        { checkInId: "ci-1", memberId: "u-1", kind: "heart" },
        { checkInId: "ci-1", memberId: "u-1", kind: "heart" },
        { checkInId: "ci-2", memberId: "u-2", kind: "siren" },
      ],
      "ci-1",
    );
    expect(reactions).toEqual({ bolt: [], heart: ["u-1"], siren: [] });

    const comments = groupCommentsForCheckIn(
      [
        {
          id: "cm-2",
          checkInId: "ci-1",
          memberId: "u-2",
          body: "Second",
          postedAt: "2026-11-18T10:02:00.000Z",
        },
        {
          id: "cm-1",
          checkInId: "ci-1",
          memberId: "u-1",
          body: "First",
          postedAt: "2026-11-18T10:01:00.000Z",
        },
      ],
      "ci-1",
    );
    expect(comments.map((c) => c.id)).toEqual(["cm-1", "cm-2"]);

    const events = buildUnlockSystemEvents({
      clubId: "club-1",
      members: MEMBERS,
      flavors: FLAVORS,
      checkIns: [
        makeStoredCheckIn({ id: "ci-1", postedAt: "2026-11-18T10:00:00.000Z" }),
        makeStoredCheckIn({ id: "ci-2", memberId: "u-2", postedAt: "2026-11-18T11:00:00.000Z" }),
        makeStoredCheckIn({
          id: "ci-3",
          flavorId: "redbull-original",
          brand: "redbull",
          offBrand: true,
        }),
      ],
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.body).toBe("Rafa unlocked Ultra Zero for the Club!");
  });

  it("builds contextual Check-In badges including Retroactive, Off-Brand, Pending Flavor, and Unverified", () => {
    expect(
      checkInContextualBadges({
        brand: "redbull",
        consumedAt: "2026-11-18T08:00:00.000Z",
        postedAt: "2026-11-18T10:00:00.000Z",
        exifCapturedAt: null,
        retroactive: true,
        unverified: true,
        status: "pending_flavor",
        hasOpenDispute: false,
      }),
    ).toEqual([
      { kind: "retro", label: "Retroactive Check-In • 2h ago" },
      { kind: "offbrand", label: "Off-Brand / Traitor Can" },
      { kind: "pending", label: "Pending Flavor" },
      { kind: "unverified", label: "⚠️ Unverified Can" },
    ]);

    expect(
      checkInContextualBadges({
        brand: "monster",
        consumedAt: "2026-11-18T09:50:00.000Z",
        postedAt: "2026-11-18T10:00:00.000Z",
        exifCapturedAt: "2026-11-18T08:00:00.000Z",
        retroactive: true,
        unverified: false,
        status: "voided",
        hasOpenDispute: true,
      }).map((b) => b.label),
    ).toEqual(["Retroactive Check-In • EXIF", "BS Disputed", "Voided"]);
  });
});
