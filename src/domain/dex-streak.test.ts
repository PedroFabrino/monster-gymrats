import { describe, expect, it } from "vitest";
import type { CheckIn } from "@/types/domain";
import { FLAVORS, MONSTER_FLAVORS } from "@/data/flavors";
import { createCheckIn, isWithinRetroWindow } from "./check-in";
import { clubDex, dexProgress, groupDexBySeries, personalDex } from "./dex";
import { globalFlavorCounts, globalRank, localFlavorCounts, rankFlavorCounts } from "./stats";
import { dayActivity, monsterStreak, monthCalendar } from "./streak";
import { dayKey, formatCalendarDate, isInWindow } from "./time";

function can(
  id: string,
  memberId: string,
  opts: { readonly day: string; readonly extra?: Partial<CheckIn> },
): CheckIn {
  return {
    ...createCheckIn({
      id,
      memberId,
      brand: "monster",
      flavorId: "ultra-zero",
      volumeMl: 473,
      rating: 4,
      consumedAt: `${opts.day}T10:00:00.000Z`,
      postedAt: `${opts.day}T10:00:00.000Z`,
      scene: "studio",
    }),
    ...opts.extra,
  };
}

describe("Flavor Dex", () => {
  it("tracks personal counts and average rating", () => {
    const dex = personalDex(
      [
        can("1", "a", { day: "2026-11-01" }),
        can("2", "a", { day: "2026-11-02", extra: { rating: 2 } }),
      ],
      "a",
    );
    expect(dex.get("ultra-zero")).toMatchObject({ count: 2, avgRating: 3 });
  });

  it("records first discoverer and champion for the Club", () => {
    const dex = clubDex([
      can("1", "b", { day: "2026-11-03" }),
      can("2", "a", { day: "2026-11-01" }),
      can("3", "b", { day: "2026-11-04" }),
    ]);
    expect(dex.get("ultra-zero")).toMatchObject({
      count: 3,
      firstDiscovererId: "a",
      championId: "b",
      championCount: 2,
    });
  });

  it("skips pending flavors and voided cans", () => {
    const dex = personalDex(
      [
        can("1", "a", { day: "2026-11-01", extra: { flavorId: null } }),
        can("2", "a", { day: "2026-11-01", extra: { status: "voided" } }),
      ],
      "a",
    );
    expect(dex.size).toBe(0);
    expect(dexProgress(dex, MONSTER_FLAVORS).pct).toBe(0);
  });

  it("handles an empty catalog", () => {
    expect(dexProgress(new Set(), [])).toEqual({ unlocked: 0, total: 0, pct: 0 });
  });
});

describe("Monster Streak", () => {
  it("counts consecutive Monster days and ignores Off-Brand days", () => {
    const activity = dayActivity(
      [
        can("1", "a", { day: "2026-11-15" }),
        can("2", "a", { day: "2026-11-16", extra: { brand: "redbull" } }),
        can("3", "a", { day: "2026-11-17" }),
        can("4", "a", { day: "2026-11-18" }),
      ],
      "a",
    );
    expect(activity.get("2026-11-16")).toBe("offbrand");
    expect(monsterStreak(activity, "2026-11-18")).toEqual({ current: 2, longest: 2 });
  });

  it("keeps the streak alive if today has no Check-In yet", () => {
    const activity = dayActivity([can("1", "a", { day: "2026-11-17" })], "a");
    expect(monsterStreak(activity, "2026-11-18").current).toBe(1);
  });

  it("returns zero for no activity", () => {
    expect(monsterStreak(new Map(), "2026-11-18")).toEqual({ current: 0, longest: 0 });
  });

  it("builds a month calendar with future days", () => {
    const cal = monthCalendar(new Map([["2026-11-02", "monster"]]), "2026-11", "2026-11-18");
    expect(cal.cells).toHaveLength(30);
    expect(cal.cells[1]?.kind).toBe("monster");
    expect(cal.cells[0]?.kind).toBe("rest");
    expect(cal.cells[29]?.kind).toBe("future");
  });
});

describe("Flavor Counts & retro window", () => {
  it("separates Monster and Off-Brand counts", () => {
    const list = [
      can("1", "a", { day: "2026-11-18" }),
      can("2", "a", {
        day: "2026-11-18",
        extra: { brand: "redbull", flavorId: "redbull-sugarfree" },
      }),
    ];
    const opts = { window: "all" as const, nowIso: "2026-11-18T21:00:00.000Z" };
    expect(localFlavorCounts(list, { ...opts, offBrand: false })).toEqual([
      { flavorId: "ultra-zero", count: 1 },
    ]);
    expect(localFlavorCounts(list, { ...opts, offBrand: true })[0]?.flavorId).toBe(
      "redbull-sugarfree",
    );
  });

  it("ranks Ultra Zero first globally, adds new cans once, and excludes voided cans", () => {
    expect(globalRank(FLAVORS, "ultra-zero", "all")?.rank).toBe(1);
    expect(globalRank(FLAVORS, "nope", "all")).toBeNull();
    const base = globalRank(FLAVORS, "ultra-zero", "all")?.count ?? 0;
    const withLive = globalFlavorCounts(FLAVORS, {
      window: "all",
      offBrand: false,
      checkIns: [
        can("seed-1", "a", { day: "2026-11-18", extra: { status: "voided" } }),
        can("new-1", "a", { day: "2026-11-18" }),
        can("new-2", "a", { day: "2026-11-18", extra: { status: "voided" } }),
      ],
      baselineIds: new Set(["seed-1"]),
    });
    expect(withLive.find((r) => r.flavorId === "ultra-zero")?.count).toBe(base);
  });

  it("allows retroactive Check-Ins up to 24h only", () => {
    expect(isWithinRetroWindow("2026-11-17T22:00:00.000Z", "2026-11-18T21:00:00.000Z")).toBe(true);
    expect(isWithinRetroWindow("2026-11-17T20:00:00.000Z", "2026-11-18T21:00:00.000Z")).toBe(false);
  });

  it("excludes Off-Brand, pending_flavor, and voided Check-Ins from personalDex and averages non-null ratings", () => {
    const canonicalIds = new Set(MONSTER_FLAVORS.map((f) => f.id));
    const entries = personalDex(
      [
        {
          memberId: "a",
          brand: "monster",
          flavorId: "ultra-zero",
          rating: null,
          consumedAt: "2026-11-10T10:00:00.000Z",
          status: "verified",
        },
        {
          memberId: "a",
          brand: "monster",
          flavorId: "ultra-zero",
          rating: 5,
          consumedAt: "2026-11-08T09:00:00.000Z",
          status: "verified",
        },
        {
          memberId: "a",
          brand: "monster",
          flavorId: "ultra-zero",
          rating: 3,
          consumedAt: "2026-11-09T09:00:00.000Z",
          status: "verified",
        },
        {
          memberId: "a",
          brand: "monster",
          flavorId: "mango-loco",
          rating: null,
          consumedAt: "2026-11-12T10:00:00.000Z",
          status: "verified",
        },
        {
          memberId: "a",
          brand: "redbull",
          flavorId: "redbull-original",
          rating: 5,
          consumedAt: "2026-11-12T11:00:00.000Z",
          status: "verified",
        },
        {
          memberId: "a",
          brand: "monster",
          flavorId: "prov-temp-1",
          rating: 5,
          consumedAt: "2026-11-12T12:00:00.000Z",
          status: "pending_flavor",
        },
      ],
      "a",
      canonicalIds,
    );

    expect(entries.get("ultra-zero")).toEqual({
      count: 3,
      avgRating: 4,
      ratedCount: 2,
      firstAt: "2026-11-08T09:00:00.000Z",
    });
    expect(entries.get("mango-loco")).toEqual({
      count: 1,
      avgRating: null,
      ratedCount: 0,
      firstAt: "2026-11-12T10:00:00.000Z",
    });
    expect(entries.has("redbull-original")).toBe(false);
    expect(entries.has("prov-temp-1")).toBe(false);

    const bySeries = groupDexBySeries(FLAVORS, entries);
    expect(bySeries.find((s) => s.series === "Ultra")?.unlocked).toBe(1);
    expect(bySeries.find((s) => s.series === "Juice")?.unlocked).toBe(1);
  });

  it("groups streaks accurately in the Member's local timezone across UTC midnight and ranks counts cleanly", () => {
    expect(dayKey("2026-11-18T01:30:00.000Z", "America/Sao_Paulo")).toBe("2026-11-17");
    expect(dayKey("2026-11-18T16:30:00.000Z", "Asia/Tokyo")).toBe("2026-11-19");
    expect(dayKey("2026-11-18T16:30:00.000Z", "Mars/Olympus")).toBe("2026-11-18");
    expect(formatCalendarDate("2026-11-18T01:30:00.000Z", "America/Sao_Paulo")).toBe(
      "Nov 17, 2026",
    );

    const checkIns = [
      can("1", "a", { day: "2026-11-16", extra: { consumedAt: "2026-11-17T01:00:00.000Z" } }),
      can("2", "a", { day: "2026-11-17", extra: { consumedAt: "2026-11-18T01:00:00.000Z" } }),
      can("3", "a", {
        day: "2026-11-18",
        extra: {
          brand: "redbull",
          flavorId: "redbull-original",
          consumedAt: "2026-11-18T15:00:00.000Z",
        },
      }),
    ];
    const spActivity = dayActivity(checkIns, "a", "America/Sao_Paulo");
    expect(spActivity.get("2026-11-16")).toBe("monster");
    expect(spActivity.get("2026-11-17")).toBe("monster");
    expect(spActivity.get("2026-11-18")).toBe("offbrand");
    expect(
      monsterStreak(spActivity, dayKey("2026-11-18T18:00:00.000Z", "America/Sao_Paulo")),
    ).toEqual({
      current: 2,
      longest: 2,
    });

    const canonicalAll = new Set(FLAVORS.map((f) => f.id));
    const single = can("dup-1", "a", {
      day: "2026-11-18",
      extra: { consumedAt: "2026-11-18T12:00:00.000Z" },
    });
    const deduped = localFlavorCounts([single, single], {
      window: "week",
      nowIso: "2026-11-18T18:00:00.000Z",
      offBrand: false,
      canonicalFlavorIds: canonicalAll,
    });
    expect(rankFlavorCounts(deduped, canonicalAll)).toEqual([
      { flavorId: "ultra-zero", count: 1, rank: 1 },
    ]);
    expect(isInWindow("2026-11-18T20:00:00-03:00", "week", "2026-11-18T23:30:00.000Z")).toBe(true);
    expect(isInWindow("2026-11-18T23:33:00.000Z", "week", "2026-11-18T23:30:00.000Z")).toBe(true);
    expect(isInWindow("2026-11-18T23:40:00.000Z", "week", "2026-11-18T23:30:00.000Z")).toBe(false);
  });

  it("handles DST transitions and excludes voided while keeping pending_flavor Monster streak days", () => {
    expect(dayKey("2026-03-08T06:30:00.000Z", "America/New_York")).toBe("2026-03-08");
    expect(dayKey("2026-11-01T04:30:00.000Z", "America/New_York")).toBe("2026-11-01");
    expect(dayKey("2026-11-01T03:30:00.000Z", "America/New_York")).toBe("2026-10-31");

    const activity = dayActivity(
      [
        can("s1", "a", { day: "2026-10-31", extra: { consumedAt: "2026-11-01T03:30:00.000Z" } }),
        can("s2", "a", {
          day: "2026-11-01",
          extra: {
            consumedAt: "2026-11-01T06:30:00.000Z",
            flavorId: "prov-1",
            status: "pending_flavor",
          },
        }),
        can("s3", "a", {
          day: "2026-11-02",
          extra: { consumedAt: "2026-11-02T15:00:00.000Z", status: "voided" },
        }),
      ],
      "a",
      "America/New_York",
    );
    expect(activity.get("2026-10-31")).toBe("monster");
    expect(activity.get("2026-11-01")).toBe("monster");
    expect(activity.has("2026-11-02")).toBe(false);
    expect(monsterStreak(activity, "2026-11-02")).toEqual({ current: 2, longest: 2 });
  });
});
