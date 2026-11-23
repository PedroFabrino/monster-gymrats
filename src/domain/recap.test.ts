import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import type { Challenge, Club, Member, StoredCheckIn } from "@/types/domain";
import { assembleChallengeDetailProjection } from "./challenge";
import { buildChallengeRecap } from "./challenge-recap";
import { buildClubWrappedRecap, buildPersonalWrappedRecap, WrappedRecapQuerySchema } from "./recap";

function makeMember(id: string, displayName: string, timezone = "UTC"): Member {
  return {
    id,
    displayName,
    handle: displayName.toLowerCase(),
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone,
    signatureFlavorId: "ultra-zero",
  };
}

function makeCheckIn(input: {
  readonly id: string;
  readonly memberId: string;
  readonly flavorId: string;
  readonly brand?: "monster" | "redbull";
  readonly consumedAt: string;
  readonly status?: "verified" | "voided";
}): StoredCheckIn {
  const brand = input.brand ?? "monster";
  return {
    id: input.id,
    memberId: input.memberId,
    brand,
    flavorId: input.flavorId,
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "",
    photoPath: null,
    photoSha256: `sha-${input.id}`,
    photoPhash: `0000000000000001`,
    exifCapturedAt: null,
    consumedAt: input.consumedAt,
    postedAt: input.consumedAt,
    retroactive: false,
    unverified: false,
    offBrand: brand !== "monster",
    status: input.status ?? "verified",
  };
}

describe("WrappedRecapQuerySchema", () => {
  it("requires clubId when scope is club and defaults to personal month", () => {
    expect(WrappedRecapQuerySchema.parse({})).toEqual({ scope: "personal", period: "month" });
    expect(WrappedRecapQuerySchema.safeParse({ scope: "club", period: "year" }).success).toBe(
      false,
    );
    expect(
      WrappedRecapQuerySchema.safeParse({ scope: "club", period: "year", clubId: "night-shift" })
        .success,
    ).toBe(true);
  });
});

describe("buildPersonalWrappedRecap and buildClubWrappedRecap", () => {
  const rafa = makeMember("u-rafa", "Rafa");
  const bia = makeMember("u-bia", "Bia");
  const club: Club = {
    id: "night-shift",
    name: "Night Shift",
    inviteCode: "NIGHT-1",
    memberIds: ["u-rafa", "u-bia"],
    adminIds: ["u-rafa"],
    tagline: "Late shift cans",
  };
  const nowIso = "2026-11-20T18:00:00.000Z";

  const checkIns: readonly StoredCheckIn[] = [
    // Unlocked Ultra Zero months ago (counts in year/all, NOT as a new unlock in month)
    makeCheckIn({
      id: "ci-old",
      memberId: "u-rafa",
      flavorId: "ultra-zero",
      consumedAt: "2026-03-10T12:00:00.000Z",
    }),
    // Recent month streak + Mango Loco first unlock inside month
    makeCheckIn({
      id: "ci-m1",
      memberId: "u-rafa",
      flavorId: "mango-loco",
      consumedAt: "2026-11-18T12:00:00.000Z",
    }),
    makeCheckIn({
      id: "ci-m2",
      memberId: "u-rafa",
      flavorId: "mango-loco",
      consumedAt: "2026-11-19T12:00:00.000Z",
    }),
    makeCheckIn({
      id: "ci-m3",
      memberId: "u-rafa",
      flavorId: "ultra-zero",
      consumedAt: "2026-11-20T12:00:00.000Z",
    }),
    // Off-brand check-in inside month (counts in totalCans, excluded from Monster Dex/Streak)
    makeCheckIn({
      id: "ci-rb",
      memberId: "u-rafa",
      flavorId: "redbull-original",
      brand: "redbull",
      consumedAt: "2026-11-20T15:00:00.000Z",
    }),
    // Voided check-in must be ignored everywhere
    makeCheckIn({
      id: "ci-void",
      memberId: "u-rafa",
      flavorId: "pipeline-punch",
      consumedAt: "2026-11-20T16:00:00.000Z",
      status: "voided",
    }),
    // Bia leads Ultra Zero in Club during month
    makeCheckIn({
      id: "ci-b1",
      memberId: "u-bia",
      flavorId: "ultra-zero",
      consumedAt: "2026-11-17T12:00:00.000Z",
    }),
    makeCheckIn({
      id: "ci-b2",
      memberId: "u-bia",
      flavorId: "ultra-zero",
      consumedAt: "2026-11-18T12:00:00.000Z",
    }),
  ];

  it("aggregates Monthly Personal Wrapped stats, new Dex unlocks, streak, and Club crowns", () => {
    const rafaMine = checkIns.filter((c) => c.memberId === "u-rafa");
    const card = buildPersonalWrappedRecap({
      member: rafa,
      period: "month",
      nowIso,
      checkIns: rafaMine,
      clubDetails: [{ club, checkIns }],
      flavors: FLAVORS,
    });

    expect(card.totalCans).toBe(4);
    expect(card.monsterCans).toBe(3);
    expect(card.offBrandCans).toBe(1);
    expect(card.dexProgress.unlocked).toBe(2);
    expect(card.newDexUnlocksCount).toBe(1);
    expect(card.newDexUnlockNames).toEqual(["Juice Mango Loco"]);
    expect(card.streakCurrent).toBe(3);
    expect(card.streakLongest).toBe(3);
    // Rafa holds Mango Loco crown (2 vs 0); Bia holds Ultra Zero crown (2 vs 1)
    expect(card.crownsCount).toBe(1);
    expect(card.crowns[0]?.flavorId).toBe("mango-loco");
    expect(card.topFlavors[0]?.flavorId).toBe("mango-loco");
  });

  it("aggregates Yearly Club Wrapped stats including cooperative Dex, best streak, and crowns", () => {
    const card = buildClubWrappedRecap({
      club,
      members: [rafa, bia],
      period: "year",
      nowIso,
      checkIns,
      flavors: FLAVORS,
    });

    expect(card.totalCans).toBe(7);
    expect(card.monsterCans).toBe(6);
    expect(card.newDexUnlocksCount).toBe(2);
    expect(card.streakLongest).toBe(3);
    expect(card.streakLeaderName).toBe("Rafa");
    expect(card.crownsCount).toBe(2);

    const emptyAll = buildPersonalWrappedRecap({
      member: bia,
      period: "all",
      nowIso,
      checkIns: [],
      flavors: FLAVORS,
      clubDetails: [],
    });
    expect(emptyAll.totalCans).toBe(0);
    expect(emptyAll.monsterCans).toBe(0);
    expect(emptyAll.dexProgress.unlocked).toBe(0);
    expect(emptyAll.topFlavors).toEqual([]);
    expect(emptyAll.crowns).toEqual([]);
  });
});

describe("buildChallengeRecap", () => {
  it("computes winner, podium, Club winner, new Dex unlocks, streak, and Flavor Champions", () => {
    const rafa = makeMember("u-rafa", "Rafa");
    const bia = makeMember("u-bia", "Bia");
    const club: Club = {
      id: "night-shift",
      name: "Night Shift",
      inviteCode: "NIGHT-1",
      memberIds: ["u-rafa", "u-bia"],
      adminIds: ["u-rafa"],
      tagline: "",
    };
    const challenge: Challenge = {
      id: "c-sprint",
      name: "November Sprint",
      scope: "community",
      clubId: null,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-19T23:59:59.000Z",
      playerCount: 2,
      joined: true,
    };
    const checkIns = [
      makeCheckIn({
        id: "ch-1",
        memberId: "u-rafa",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-10T10:00:00.000Z",
      }),
      makeCheckIn({
        id: "ch-2",
        memberId: "u-rafa",
        flavorId: "mango-loco",
        consumedAt: "2026-11-11T10:00:00.000Z",
      }),
      makeCheckIn({
        id: "ch-3",
        memberId: "u-bia",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-12T10:00:00.000Z",
      }),
    ];
    const detail = assembleChallengeDetailProjection({
      challenge,
      participantMembers: [rafa, bia],
      enrolledClubs: [club],
      checkIns,
      flavors: FLAVORS,
      viewerMemberId: "u-rafa",
      nowIso: "2026-11-20T12:00:00.000Z",
    });

    const recap = buildChallengeRecap({
      detail,
      checkIns,
      participants: [rafa, bia],
      flavors: FLAVORS,
      clubName: null,
      viewerMemberId: "u-rafa",
      nowIso: "2026-11-20T12:00:00.000Z",
    });

    expect(recap.completed).toBe(true);
    expect(recap.winner?.memberId).toBe("u-rafa");
    expect(recap.topClubWinner?.clubId).toBe("night-shift");
    expect(recap.totalCans).toBe(3);
    expect(recap.newDexUnlocksCount).toBe(2);
    expect(recap.bestStreakDays).toBe(2);
    expect(recap.flavorChampions.length).toBeGreaterThan(0);
    expect(recap.shareText).toContain("November Sprint");

    const emptyDetail = assembleChallengeDetailProjection({
      challenge,
      participantMembers: [rafa, bia],
      enrolledClubs: [club],
      checkIns: [],
      flavors: FLAVORS,
      viewerMemberId: "u-rafa",
      nowIso: "2026-11-05T12:00:00.000Z",
    });
    const activeEmptyRecap = buildChallengeRecap({
      detail: emptyDetail,
      checkIns: [],
      participants: [rafa, bia],
      flavors: FLAVORS,
      clubName: null,
      viewerMemberId: "u-rafa",
      nowIso: "2026-11-05T12:00:00.000Z",
    });
    expect(activeEmptyRecap.completed).toBe(false);
    expect(activeEmptyRecap.winner).toBeNull();
    expect(activeEmptyRecap.topClubWinner).toBeNull();
    expect(activeEmptyRecap.totalCans).toBe(0);
    expect(activeEmptyRecap.flavorChampions).toEqual([]);
  });
});
