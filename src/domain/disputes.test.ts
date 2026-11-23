import { describe, expect, it } from "vitest";
import {
  DISPUTE_REASONS,
  DISPUTE_WINDOW_HOURS,
  disputeQuorum,
  isDisputeActive,
  isDisputeExpired,
  openDispute,
  OpenDisputeInputSchema,
  PatchDisputeInputSchema,
  resolveDispute,
  ResolveDisputeInputSchema,
  voteOnDispute,
} from "./disputes";

describe("disputeQuorum", () => {
  it("enforces at least 2 votes in small Clubs and ceil(30%) in larger Clubs", () => {
    expect(disputeQuorum(0)).toBe(2);
    expect(disputeQuorum(1)).toBe(2);
    expect(disputeQuorum(2)).toBe(2);
    expect(disputeQuorum(5)).toBe(2);
    expect(disputeQuorum(6)).toBe(2);
    expect(disputeQuorum(7)).toBe(3);
    expect(disputeQuorum(10)).toBe(3);
    expect(disputeQuorum(11)).toBe(4);
    expect(disputeQuorum(20)).toBe(6);
  });
});

describe("dispute lifecycle state machine", () => {
  const NOW = "2026-11-18T12:00:00.000Z";

  it("opens with raiser as vote #1, accepts unique votes within 48h, and voids at quorum", () => {
    const dispute = openDispute({
      id: "d-1",
      raisedBy: "u-bia",
      reason: DISPUTE_REASONS[0],
      nowIso: NOW,
      activeMemberCount: 10,
    });
    expect(dispute.votesNeeded).toBe(3);
    expect(dispute.voterIds).toEqual(["u-bia"]);
    expect(dispute.status).toBe("open");
    expect(dispute.expiresAt).toBe("2026-11-20T12:00:00.000Z");

    const dupVote = voteOnDispute(dispute, "u-bia", "2026-11-19T00:00:00.000Z");
    expect(dupVote).toBe(dispute);

    const vote2 = voteOnDispute(dispute, "u-pedro", "2026-11-19T00:00:00.000Z");
    expect(vote2.voterIds).toEqual(["u-bia", "u-pedro"]);
    expect(vote2.status).toBe("open");

    const vote3 = voteOnDispute(vote2, "u-lucas", "2026-11-20T12:00:00.000Z");
    expect(vote3.voterIds).toEqual(["u-bia", "u-pedro", "u-lucas"]);
    expect(vote3.status).toBe("voided");

    const afterVoid = voteOnDispute(vote3, "u-maria", "2026-11-20T12:00:00.000Z");
    expect(afterVoid).toBe(vote3);
  });

  it("rejects votes past the 48-hour expiry window including offset timestamps", () => {
    const dispute = openDispute({
      id: "d-exp",
      raisedBy: "u-bia",
      reason: DISPUTE_REASONS[1],
      nowIso: NOW,
      activeMemberCount: 5,
    });
    expect(DISPUTE_WINDOW_HOURS).toBe(48);
    expect(isDisputeExpired(dispute, "2026-11-20T12:00:00.000Z")).toBe(false);
    expect(isDisputeActive(dispute, "2026-11-20T12:00:00.000Z")).toBe(true);
    expect(isDisputeExpired(dispute, "2026-11-20T15:00:00.000Z")).toBe(true);
    expect(isDisputeExpired(dispute, "2026-11-20T10:00:00.000-03:00")).toBe(true);
    expect(isDisputeExpired(dispute, "not-a-timestamp")).toBe(true);
    expect(isDisputeActive(dispute, "2026-11-20T12:00:01.000Z")).toBe(false);

    const lateVote = voteOnDispute(dispute, "u-pedro", "2026-11-20T12:00:01.000Z");
    expect(lateVote).toBe(dispute);
    expect(lateVote.status).toBe("open");
  });

  it("supports admin clear and admin void only while open", () => {
    const open = openDispute({
      id: "d-adm",
      raisedBy: "u-bia",
      reason: DISPUTE_REASONS[2],
      nowIso: NOW,
      activeMemberCount: 8,
    });
    const cleared = resolveDispute(open, "cleared");
    expect(cleared.status).toBe("cleared");
    expect(isDisputeActive(cleared, NOW)).toBe(false);
    expect(resolveDispute(cleared, "voided").status).toBe("cleared");
    expect(resolveDispute(open, "voided").status).toBe("voided");
  });

  it("validates structured Dispute reasons and action schemas", () => {
    expect(DISPUTE_REASONS).toEqual([
      "Store Shelf / Didn't Drink",
      "Reused Photo",
      "Wrong Flavor",
      "Not a Monster",
    ]);
    expect(OpenDisputeInputSchema.parse({ reason: "Reused Photo" })).toEqual({
      reason: "Reused Photo",
    });
    expect(OpenDisputeInputSchema.safeParse({ reason: "Custom freeform" }).success).toBe(false);
    expect(ResolveDisputeInputSchema.parse({ outcome: "cleared" })).toEqual({ outcome: "cleared" });
    expect(
      ResolveDisputeInputSchema.safeParse({ outcome: "cleared", reason: "Ignored" }).success,
    ).toBe(false);
    expect(
      PatchDisputeInputSchema.parse({ action: "resolve", outcome: "voided", reason: "Fake can" }),
    ).toEqual({ action: "resolve", outcome: "voided", reason: "Fake can" });
    expect(PatchDisputeInputSchema.parse({ action: "vote" })).toEqual({ action: "vote" });
  });
});
