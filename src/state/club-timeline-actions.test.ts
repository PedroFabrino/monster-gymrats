import { describe, expect, it, vi } from "vitest";
import type { BrowserClubTimelineGateway } from "@/application/ports";
import { ME_ID } from "@/data/mock-data";
import { createInitialState } from "./app-state";
import {
  executeGatewayMutation,
  runDisputeGatewayMutation,
  validatePreviewOpenDispute,
  validatePreviewResolveDispute,
  validatePreviewVoteDispute,
} from "./club-timeline-actions";

describe("club-timeline-actions preview validators", () => {
  const base = createInitialState();
  const ownId = base.checkIns.find((c) => c.memberId === ME_ID)?.id ?? "";
  const friendId = base.checkIns.find((c) => c.memberId !== ME_ID && c.dispute === null)?.id ?? "";
  const openId = base.checkIns.find((c) => c.dispute?.status === "open")?.id ?? "";

  it("blocks self-dispute and active or cleared re-disputes in preview", () => {
    expect(validatePreviewOpenDispute(base, ownId)).toBe("You cannot dispute your own Check-In");
    expect(validatePreviewOpenDispute(base, friendId)).toBeNull();
    expect(validatePreviewOpenDispute(base, openId)).toBe("A Dispute is already open");

    const clearedState = {
      ...base,
      checkIns: base.checkIns.map((c) =>
        c.id === friendId
          ? {
              ...c,
              dispute: {
                id: "d-c",
                raisedBy: "u-bia",
                reason: "Wrong Flavor",
                voterIds: ["u-bia"],
                votesNeeded: 2,
                expiresAt: "2026-11-20T00:00:00.000Z",
                status: "cleared" as const,
              },
            }
          : c,
      ),
    };
    expect(validatePreviewOpenDispute(clearedState, friendId)).toBe(
      "Cleared Check-Ins cannot be re-disputed",
    );
  });

  it("blocks expired votes and validates admin resolution paths in preview", () => {
    expect(
      validatePreviewVoteDispute({ ...base, nowIso: "2026-11-30T00:00:00.000Z" }, openId),
    ).toBe("Dispute voting window has expired");
    expect(validatePreviewResolveDispute(base, friendId, "cleared")).toBe(
      "Only an open Dispute can be cleared",
    );
    expect(validatePreviewResolveDispute(base, friendId, "voided")).toBeNull();
  });
});

describe("club-timeline-actions gateway runner", () => {
  it("normalizes network failures and cascades Clubs/Challenges invalidation when voided or resolved", async () => {
    const onSuccess = vi.fn();
    const onError = vi.fn();
    expect(
      await executeGatewayMutation({
        task: () => Promise.reject(new Error("offline")),
        fallbackError: "Network error",
        onSuccess,
        onError,
      }),
    ).toBe("Network error");
    expect(onError).toHaveBeenCalledWith("Network error");

    const invalidateTimeline = vi.fn();
    const invalidateClubs = vi.fn();
    const invalidateChallenges = vi.fn();
    const showToast = vi.fn();
    const gateway: Pick<BrowserClubTimelineGateway, "voteDispute"> = {
      voteDispute: vi.fn().mockResolvedValue({
        ok: true,
        checkInStatus: "voided",
        dispute: {
          id: "d-1",
          raisedBy: "u-2",
          reason: "Reused Photo",
          voterIds: ["u-2", "u-3"],
          votesNeeded: 2,
          expiresAt: "2026-11-20T00:00:00.000Z",
          status: "voided",
        },
      }),
    };

    expect(
      await runDisputeGatewayMutation({
        deps: {
          clubId: "club-1",
          invalidateTimeline,
          invalidateClubs,
          invalidateChallenges,
          showToast,
        },
        call: (clubId) => gateway.voteDispute({ clubId, checkInId: "ci-1" }),
      }),
    ).toBeNull();
    expect(invalidateTimeline).toHaveBeenCalledTimes(1);
    expect(invalidateClubs).toHaveBeenCalledTimes(1);
    expect(invalidateChallenges).toHaveBeenCalledTimes(1);
  });
});
