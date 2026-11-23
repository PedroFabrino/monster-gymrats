import { z } from "zod";
import type { Dispute } from "@/types/domain";

export const DISPUTE_WINDOW_HOURS = 48;
const MIN_DISPUTE_VOTES = 2;
const DISPUTE_QUORUM_RATIO = 0.3;

export const DISPUTE_REASONS = [
  "Store Shelf / Didn't Drink",
  "Reused Photo",
  "Wrong Flavor",
  "Not a Monster",
] as const;

const DisputeReasonSchema = z
  .string()
  .trim()
  .min(3, "Dispute reason must be at least 3 characters")
  .max(160, "Dispute reason must be 160 characters or fewer");

export const OpenDisputeInputSchema = z.object({
  reason: z.enum(DISPUTE_REASONS),
});

export const ResolveDisputeInputSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("cleared") }).strict(),
  z.object({ outcome: z.literal("voided"), reason: DisputeReasonSchema.optional() }),
]);

export const PatchDisputeInputSchema = z
  .discriminatedUnion("action", [
    z.object({ action: z.literal("vote") }),
    z.object({
      action: z.literal("resolve"),
      outcome: z.enum(["cleared", "voided"]),
      reason: DisputeReasonSchema.optional(),
    }),
  ])
  .refine(
    (data) => data.action !== "resolve" || data.outcome === "voided" || data.reason === undefined,
    { message: "Reason is only allowed when voiding a Check-In", path: ["reason"] },
  );

/** Computes required votes for upholding a Dispute: max(2, ceil(30% of active Club members)). */
export function disputeQuorum(activeMemberCount: number): number {
  return Math.max(
    MIN_DISPUTE_VOTES,
    Math.ceil(DISPUTE_QUORUM_RATIO * Math.max(0, activeMemberCount)),
  );
}

/** Returns true when nowIso exceeds the 48-hour Dispute voting window or timestamps are invalid. */
export function isDisputeExpired(dispute: Pick<Dispute, "expiresAt">, nowIso: string): boolean {
  const nowMs = Date.parse(nowIso);
  const expMs = Date.parse(dispute.expiresAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(expMs)) return true;
  return nowMs > expMs;
}

/** Returns true when a Dispute is open and still within its 48-hour voting window. */
export function isDisputeActive(
  dispute: Pick<Dispute, "status" | "expiresAt"> | null | undefined,
  nowIso: string,
): boolean {
  return (
    dispute !== null &&
    dispute !== undefined &&
    dispute.status === "open" &&
    !isDisputeExpired(dispute, nowIso)
  );
}

/** Creates a new 48-hour open Dispute with the raiser counted as vote #1. */
export function openDispute(input: {
  readonly id: string;
  readonly raisedBy: string;
  readonly reason: string;
  readonly nowIso: string;
  readonly activeMemberCount: number;
}): Dispute {
  const expires = new Date(Date.parse(input.nowIso) + DISPUTE_WINDOW_HOURS * 3_600_000);
  return {
    id: input.id,
    raisedBy: input.raisedBy,
    reason: input.reason,
    voterIds: [input.raisedBy],
    votesNeeded: disputeQuorum(input.activeMemberCount),
    expiresAt: expires.toISOString(),
    status: "open",
  };
}

/** Records a distinct member BS vote within 48h and transitions to voided when quorum is reached. */
export function voteOnDispute(dispute: Dispute, voterId: string, nowIso: string): Dispute {
  if (!isDisputeActive(dispute, nowIso) || dispute.voterIds.includes(voterId)) return dispute;
  const voterIds = [...dispute.voterIds, voterId];
  return {
    ...dispute,
    voterIds,
    status: voterIds.length >= dispute.votesNeeded ? "voided" : "open",
  };
}

/** Resolves an open Dispute by Admin override (clear or uphold/void). */
export function resolveDispute(dispute: Dispute, outcome: "cleared" | "voided"): Dispute {
  return dispute.status === "open" ? { ...dispute, status: outcome } : dispute;
}
