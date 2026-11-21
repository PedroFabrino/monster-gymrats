import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import type { Challenge, Club, Member, StoredCheckIn } from "@/types/domain";
import {
  assembleChallengeDetailProjection,
  buildChallengeSlug,
  CreateChallengeInputSchema,
  EnrollChallengeInputSchema,
} from "./challenge";

const MEMBERS: readonly Member[] = [
  {
    id: "u-rafa",
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  },
  {
    id: "u-pedro",
    displayName: "Pedro",
    handle: "pedro",
    avatarColor: "#00D4FF",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-paradise",
  },
  {
    id: "u-bia",
    displayName: "Bia",
    handle: "bia",
    avatarColor: "#FF4D8D",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-rosa",
  },
];

function makeStored(overrides: Partial<StoredCheckIn> = {}): StoredCheckIn {
  return {
    id: "ci-1",
    memberId: "u-rafa",
    brand: "monster",
    flavorId: "ultra-zero",
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "",
    photoPath: null,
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

const COMMUNITY_DEX: Challenge = {
  id: "g-dex-2026",
  name: "Global Monster Dex 2026",
  scope: "community",
  clubId: null,
  brandRule: "monster_only",
  scoring: "total_cans",
  dailyPointCap: 1,
  startsAt: "2026-11-01T00:00:00.000Z",
  endsAt: "2026-11-30T23:59:59.000Z",
  playerCount: 3,
  joined: true,
};

describe("Challenge domain schemas & projection", () => {
  it("validates Club and Community Challenge creation inputs and rejects invalid combinations", () => {
    expect(
      CreateChallengeInputSchema.safeParse({
        name: "Night Shift Sprint",
        scope: "club",
        clubId: "night-shift",
        startsAt: "2026-11-01T00:00:00.000Z",
        endsAt: "2026-11-30T23:59:59.000Z",
      }).success,
    ).toBe(true);

    expect(
      CreateChallengeInputSchema.safeParse({
        name: "Missing Club",
        scope: "club",
        clubId: null,
        startsAt: "2026-11-01T00:00:00.000Z",
        endsAt: "2026-11-30T23:59:59.000Z",
      }).success,
    ).toBe(false);

    expect(
      CreateChallengeInputSchema.safeParse({
        name: "Leaky Community",
        scope: "community",
        clubId: "night-shift",
        startsAt: "2026-11-01T00:00:00.000Z",
        endsAt: "2026-11-30T23:59:59.000Z",
      }).success,
    ).toBe(false);

    expect(
      CreateChallengeInputSchema.safeParse({
        name: "Reversed Dates",
        scope: "community",
        startsAt: "2026-11-30T00:00:00.000Z",
        endsAt: "2026-11-01T00:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(EnrollChallengeInputSchema.parse({})).toEqual({ clubId: null, enrolled: true });
    expect(buildChallengeSlug("Global Dex!", "community", "abc123")).toBe("g-global-dex-abc123");
  });

  it("computes Individual, Club Total, Club Average, Off-Brand filtering, and uncapped Flavor Dex projections", () => {
    const bigClub: Club = {
      id: "big-club",
      name: "Big Club",
      inviteCode: "BIG-1",
      memberIds: ["u-rafa", "u-pedro"],
      adminIds: ["u-rafa"],
      tagline: "Two members",
    };
    const soloClub: Club = {
      id: "solo-club",
      name: "Solo Club",
      inviteCode: "SOLO-1",
      memberIds: ["u-bia"],
      adminIds: ["u-bia"],
      tagline: "One member",
    };

    const checkIns: readonly StoredCheckIn[] = [
      makeStored({
        id: "ci-r1",
        memberId: "u-rafa",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-18T08:00:00.000Z",
      }),
      makeStored({
        id: "ci-r2",
        memberId: "u-rafa",
        flavorId: "mango-loco",
        consumedAt: "2026-11-18T15:00:00.000Z",
      }),
      makeStored({
        id: "ci-r-off",
        memberId: "u-rafa",
        brand: "redbull",
        offBrand: true,
        flavorId: "redbull-original",
        consumedAt: "2026-11-18T18:00:00.000Z",
      }),
      makeStored({
        id: "ci-b1",
        memberId: "u-bia",
        flavorId: "ultra-rosa",
        consumedAt: "2026-11-18T09:00:00.000Z",
      }),
      makeStored({
        id: "ci-b2",
        memberId: "u-bia",
        flavorId: "ultra-rosa",
        consumedAt: "2026-11-19T09:00:00.000Z",
      }),
    ];

    const detail = assembleChallengeDetailProjection({
      challenge: COMMUNITY_DEX,
      participantMembers: MEMBERS,
      enrolledClubs: [bigClub, soloClub],
      checkIns,
      flavors: FLAVORS,
      viewerMemberId: "u-rafa",
      nowIso: "2026-11-18T21:00:00.000Z",
    });

    expect(
      detail.individualStandings.map((s) => [s.memberId, s.points, s.cans, s.cappedOut]),
    ).toEqual([
      ["u-bia", 2, 2, 0],
      ["u-rafa", 1, 2, 1],
      ["u-pedro", 0, 0, 0],
    ]);
    expect(detail.clubTotalStandings.map((c) => [c.clubId, c.totalPoints])).toEqual([
      ["solo-club", 2],
      ["big-club", 1],
    ]);
    expect(detail.clubAverageStandings.map((c) => [c.clubId, c.averagePoints])).toEqual([
      ["solo-club", 2],
      ["big-club", 0.5],
    ]);
    expect(detail.unlockedFlavorIds).toEqual(["mango-loco", "ultra-rosa", "ultra-zero"]);
    expect(detail.flavorCounts).toEqual([
      { flavorId: "ultra-rosa", count: 2, rank: 1 },
      { flavorId: "mango-loco", count: 1, rank: 2 },
      { flavorId: "ultra-zero", count: 1, rank: 3 },
    ]);
    expect(detail.viewerCapNotice).toEqual({ cansToday: 2, pointsToday: 1 });
  });
});
