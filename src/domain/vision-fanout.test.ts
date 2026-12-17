import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import { CHALLENGES, CLUBS } from "@/data/mock-data";
import { SAMPLE_PRESETS } from "@/data/presets";
import { createCheckIn } from "./check-in";
import { buildClubInvitePath, normalizeInviteCode } from "./club";
import { championCrowns, clubDex } from "./dex";
import { disputeQuorum, openDispute, resolveDispute, voteOnDispute } from "./disputes";
import { buildShareOptions, toggleShareOption } from "./fanout";
import { clubFlavorCountsWithChampions, globalFlavorCounts, localFlavorCounts } from "./stats";
import { interpretVision, lookupBarcode, parseVisionResponse } from "./vision";

function presetResponse(id: string): unknown {
  return SAMPLE_PRESETS.find((p) => p.id === id)?.visionResponse;
}

describe("vision interpretation", () => {
  it("matches a clear shot with runners-up", () => {
    const result = interpretVision(presetResponse("clear"), FLAVORS);
    expect(result).toMatchObject({ kind: "match", flavorId: "ultra-zero", confidence: 0.98 });
    if (result.kind === "match") expect(result.runnersUp).toHaveLength(3);
  });

  it("falls back to barcode for low confidence", () => {
    expect(interpretVision(presetResponse("dark"), FLAVORS).kind).toBe("low_confidence");
    const preset = SAMPLE_PRESETS.find((p) => p.id === "dark");
    expect(lookupBarcode(preset?.barcode ?? "", FLAVORS)?.id).toBe("ultra-fiesta");
  });

  it("detects not-in-catalog flavors and non-can photos", () => {
    expect(interpretVision(presetResponse("unknown"), FLAVORS)).toMatchObject({
      kind: "not_in_catalog",
      guessName: "Monster Ultra Yuzu (KR Import)",
    });
    expect(interpretVision(presetResponse("noncan"), FLAVORS).kind).toBe("non_can");
  });

  it("rejects malformed responses", () => {
    expect(parseVisionResponse(null)).toBeNull();
    expect(interpretVision({ is_can: "yes" }, FLAVORS).kind).toBe("invalid");
    expect(lookupBarcode("", FLAVORS)).toBeNull();
  });
});

describe("Group Share fan-out", () => {
  const ctx = { memberId: "u-me", consumedAt: "2026-11-18T20:00:00.000Z" };

  it("selects every joined Club and active joined Challenge for Monster cans", () => {
    const options = buildShareOptions({ ...ctx, brand: "monster" }, CLUBS, CHALLENGES);
    expect(options.every((o) => o.selected)).toBe(true);
    expect(options.some((o) => o.targetId === "gas-station-gang")).toBe(false);
    expect(options.some((o) => o.targetId === "g-any-can-open")).toBe(false);
  });

  it("auto-deselects Monster-only Challenges for Off-Brand cans and locks them", () => {
    const options = buildShareOptions({ ...ctx, brand: "redbull" }, CLUBS, CHALLENGES);
    const blocked = options.find((o) => o.targetId === "c-no-skip");
    expect(blocked).toMatchObject({ selected: false, blockedReason: "Monster-only Challenge" });
    const toggled = toggleShareOption(options, blocked?.key ?? "");
    expect(toggled.find((o) => o.targetId === "c-no-skip")?.selected).toBe(false);
  });
});

describe("Disputes", () => {
  const nowIso = "2026-11-18T00:00:00.000Z";
  const dispute = openDispute({
    id: "d",
    raisedBy: "a",
    reason: "shelf",
    nowIso,
    activeMemberCount: 10,
  });

  it("computes 30% quorum with a minimum floor of 2 votes", () => {
    expect(disputeQuorum(3)).toBe(2);
    expect(disputeQuorum(5)).toBe(2);
    expect(disputeQuorum(10)).toBe(3);
    expect(disputeQuorum(12)).toBe(4);
    expect(dispute.votesNeeded).toBe(3);
  });

  it("voids after reaching the vote threshold and ignores duplicate votes", () => {
    const twice = voteOnDispute(voteOnDispute(dispute, "b", nowIso), "b", nowIso);
    expect(twice.voterIds).toHaveLength(2);
    expect(voteOnDispute(twice, "c", nowIso).status).toBe("voided");
  });

  it("ignores votes after the 48-hour dispute window expires", () => {
    const expired = voteOnDispute(dispute, "b", "2026-11-20T00:00:01.000Z");
    expect(expired.voterIds).toHaveLength(1);
    expect(expired.status).toBe("open");
  });

  it("lets admins clear an open dispute but not reopen a settled one", () => {
    const cleared = resolveDispute(dispute, "cleared");
    expect(cleared.status).toBe("cleared");
    expect(resolveDispute(cleared, "voided").status).toBe("cleared");
  });

  it("fans one Check-In to 3 Clubs (+1 each) while incrementing Personal and Global by +1", () => {
    const nowIso = "2026-11-18T21:00:00.000Z";
    const checkIn = createCheckIn({
      id: "ci-fan-1",
      memberId: "u-me",
      brand: "monster",
      flavorId: "ultra-zero",
      volumeMl: 473,
      rating: 5,
      consumedAt: "2026-11-18T20:30:00.000Z",
      postedAt: nowIso,
      scene: "gym",
    });
    const threeClubs = CLUBS.filter((c) => c.memberIds.includes("u-me"));
    expect(threeClubs).toHaveLength(3);

    const clubOptions = buildShareOptions(
      { memberId: "u-me", brand: "monster", consumedAt: checkIn.consumedAt },
      threeClubs,
      [],
    );
    expect(clubOptions.every((o) => o.selected)).toBe(true);

    const shares = clubOptions.map((o) => ({
      checkInId: checkIn.id,
      targetType: "club" as const,
      targetId: o.targetId,
    }));
    const projectedClubs = threeClubs.map((c) => shares.filter((s) => s.targetId === c.id).length);
    expect(projectedClubs).toEqual([1, 1, 1]);

    const personal = localFlavorCounts([checkIn], {
      window: "all",
      nowIso,
      offBrand: false,
    });
    expect(personal).toEqual([{ flavorId: "ultra-zero", count: 1 }]);

    const baselineGlobal =
      globalFlavorCounts(FLAVORS, { window: "all", offBrand: false }).find(
        (r) => r.flavorId === "ultra-zero",
      )?.count ?? 0;
    const afterGlobal = globalFlavorCounts(FLAVORS, {
      window: "all",
      offBrand: false,
      checkIns: [checkIn],
      baselineIds: new Set(),
      nowIso,
    }).find((r) => r.flavorId === "ultra-zero")?.count;
    expect(afterGlobal).toBe(baselineGlobal + 1);
  });

  it("attributes Club Flavor Dex first-discoverer and Flavor Champion across time windows", () => {
    const checkIns = [
      createCheckIn({
        id: "cd-1",
        memberId: "u-bob",
        brand: "monster",
        flavorId: "ultra-zero",
        volumeMl: 473,
        rating: 4,
        consumedAt: "2026-10-01T12:00:00.000Z",
        postedAt: "2026-10-01T12:05:00.000Z",
        scene: "desk",
      }),
      createCheckIn({
        id: "cd-2",
        memberId: "u-alice",
        brand: "monster",
        flavorId: "ultra-zero",
        volumeMl: 473,
        rating: 5,
        consumedAt: "2026-11-10T12:00:00.000Z",
        postedAt: "2026-11-10T12:05:00.000Z",
        scene: "gym",
      }),
      createCheckIn({
        id: "cd-3",
        memberId: "u-alice",
        brand: "monster",
        flavorId: "ultra-zero",
        volumeMl: 473,
        rating: 5,
        consumedAt: "2026-11-15T12:00:00.000Z",
        postedAt: "2026-11-15T12:05:00.000Z",
        scene: "gym",
      }),
    ];
    const dex = clubDex(checkIns);
    expect(dex.get("ultra-zero")).toMatchObject({
      count: 3,
      firstDiscovererId: "u-bob",
      championId: "u-alice",
      championCount: 2,
    });
    expect(championCrowns(dex, "u-alice")).toEqual(["ultra-zero"]);

    const monthCounts = clubFlavorCountsWithChampions(checkIns, {
      window: "month",
      nowIso: "2026-11-18T12:00:00.000Z",
      offBrand: false,
    });
    expect(monthCounts).toEqual([
      {
        flavorId: "ultra-zero",
        count: 2,
        rank: 1,
        championMemberId: "u-alice",
        championCount: 2,
      },
    ]);
    expect(normalizeInviteCode(" night-shift ")).toBe("NIGHT-SHIFT");
    expect(buildClubInvitePath("NIGHT-SHIFT")).toBe("/join/night-shift");
  });
});
