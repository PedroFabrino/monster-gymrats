import {
  isDisputeExpired,
  resolveDispute as applyDisputeResolution,
  voteOnDispute,
} from "@/domain/disputes";
import {
  groupReactionsForCheckIn,
  toPlainDispute,
  type CheckInCommentRecord,
  type CheckInDisputeRecord,
  type CheckInReactionRecord,
  type ClubChatMessage,
} from "@/domain/timeline";
import type { Comment, ReactionKind } from "@/types/domain";
import { NotFoundError, ValidationError } from "./errors";
import type {
  ClubTimelineRepository,
  DisputeMutationResult,
  OpenDisputePortInput,
  ResolveDisputePortInput,
  VoteDisputePortInput,
} from "./ports";
import type { FakeClubRepository } from "./test-club-fake";

interface FakeDisputeEntry extends CheckInDisputeRecord {
  readonly clubId: string;
}

function disputeKey(clubId: string, checkInId: string): string {
  return `${clubId}:${checkInId}`;
}

/** In-memory ClubTimelineRepository fake backed by FakeClubRepository shares and check-ins. */
export class FakeClubTimelineRepository implements ClubTimelineRepository {
  public readonly messages: ClubChatMessage[] = [];
  public readonly reactions: CheckInReactionRecord[] = [];
  public readonly comments: CheckInCommentRecord[] = [];
  public readonly disputes = new Map<string, FakeDisputeEntry>();

  public constructor(private readonly clubsRepo: FakeClubRepository) {}

  public async isCheckInSharedToClub(checkInId: string, clubId: string): Promise<boolean> {
    return this.clubsRepo.shares.some(
      (s) => s.targetType === "club" && s.targetId === clubId && s.checkInId === checkInId,
    );
  }

  public async listMessages(clubId: string): Promise<readonly ClubChatMessage[]> {
    return this.messages
      .filter((m) => m.clubId === clubId)
      .toSorted((a, b) => a.postedAt.localeCompare(b.postedAt) || a.id.localeCompare(b.id));
  }

  public async createMessage(message: ClubChatMessage): Promise<ClubChatMessage> {
    this.messages.push(message);
    return message;
  }

  public async listReactionsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInReactionRecord[]> {
    const set = new Set(checkInIds);
    return this.reactions.filter((r) => set.has(r.checkInId));
  }

  public async toggleReaction(input: {
    readonly checkInId: string;
    readonly memberId: string;
    readonly kind: ReactionKind;
  }): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }> {
    const idx = this.reactions.findIndex(
      (r) =>
        r.checkInId === input.checkInId && r.memberId === input.memberId && r.kind === input.kind,
    );
    let added = false;
    if (idx >= 0) {
      this.reactions.splice(idx, 1);
    } else {
      this.reactions.push({
        checkInId: input.checkInId,
        memberId: input.memberId,
        kind: input.kind,
      });
      added = true;
    }
    return { added, reactions: groupReactionsForCheckIn(this.reactions, input.checkInId) };
  }

  public async listCommentsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInCommentRecord[]> {
    const set = new Set(checkInIds);
    return this.comments.filter((c) => set.has(c.checkInId));
  }

  public async createComment(record: CheckInCommentRecord): Promise<Comment> {
    this.comments.push(record);
    return {
      id: record.id,
      memberId: record.memberId,
      body: record.body,
      postedAt: record.postedAt,
    };
  }

  public async listDisputesForCheckIns(
    clubId: string,
    checkInIds: readonly string[],
  ): Promise<readonly CheckInDisputeRecord[]> {
    const set = new Set(checkInIds);
    return [...this.disputes.values()].filter((d) => d.clubId === clubId && set.has(d.checkInId));
  }

  private assertOpenDisputeEligible(
    checkIn: ReturnType<FakeClubRepository["findCheckInById"]>,
    existing: FakeDisputeEntry | undefined,
    input: OpenDisputePortInput,
  ): void {
    if (checkIn?.memberId === input.raisedBy) {
      throw new ValidationError("You cannot dispute your own Check-In", {
        checkInId: ["Members cannot dispute their own Check-In"],
      });
    }
    if (checkIn?.status === "voided") {
      throw new ValidationError("Voided Check-Ins cannot be disputed", {
        checkInId: ["Check-In is already voided"],
      });
    }
    if (existing?.status === "cleared") {
      throw new ValidationError("Cleared Check-Ins cannot be re-disputed", {
        checkInId: ["Dispute was already cleared by an admin"],
      });
    }
    if (existing?.status === "open" && !isDisputeExpired(existing, input.nowIso)) {
      throw new ValidationError("A Dispute is already open on this Check-In", {
        checkInId: ["Dispute is already open"],
      });
    }
  }

  public async openDispute(input: OpenDisputePortInput): Promise<DisputeMutationResult> {
    const checkIn = this.clubsRepo.findCheckInById(input.checkInId);
    const key = disputeKey(input.clubId, input.checkInId);
    const existing = this.disputes.get(key);
    this.assertOpenDisputeEligible(checkIn, existing, input);
    const record: FakeDisputeEntry = {
      clubId: input.clubId,
      checkInId: input.checkInId,
      id: input.id,
      raisedBy: input.raisedBy,
      reason: input.reason,
      voterIds: [input.raisedBy],
      votesNeeded: input.votesNeeded,
      expiresAt: input.expiresAt,
      status: "open",
    };
    this.disputes.set(key, record);
    return { dispute: toPlainDispute(record), checkInStatus: checkIn?.status ?? "verified" };
  }

  private assertVoteEligible(
    existing: FakeDisputeEntry,
    checkIn: ReturnType<FakeClubRepository["findCheckInById"]>,
    input: VoteDisputePortInput,
  ): void {
    if (checkIn?.memberId === input.voterId) {
      throw new ValidationError("You cannot vote on a Dispute against your own Check-In", {
        checkInId: ["Authors cannot vote on their own Check-In dispute"],
      });
    }
    if (existing.status !== "open" || checkIn?.status === "voided") {
      throw new ValidationError("Dispute is no longer open", { checkInId: ["Dispute is closed"] });
    }
    if (isDisputeExpired(existing, input.nowIso)) {
      throw new ValidationError("Dispute voting window has expired", {
        checkInId: ["48h voting window has expired"],
      });
    }
    if (existing.voterIds.includes(input.voterId)) {
      throw new ValidationError("You already voted on this Dispute", {
        voterId: ["Duplicate BS vote is not allowed"],
      });
    }
  }

  public async voteDispute(input: VoteDisputePortInput): Promise<DisputeMutationResult> {
    const key = disputeKey(input.clubId, input.checkInId);
    const existing = this.disputes.get(key);
    if (existing === undefined) throw new NotFoundError("Dispute was not found");
    const checkIn = this.clubsRepo.findCheckInById(input.checkInId);
    this.assertVoteEligible(existing, checkIn, input);
    const updated = voteOnDispute(toPlainDispute(existing), input.voterId, input.nowIso);
    this.disputes.set(key, { ...updated, checkInId: input.checkInId, clubId: existing.clubId });
    if (updated.status === "voided") this.clubsRepo.markCheckInVoided(input.checkInId);
    return {
      dispute: updated,
      checkInStatus: updated.status === "voided" ? "voided" : (checkIn?.status ?? "verified"),
    };
  }

  private clearOpenDispute(
    key: string,
    existing: FakeDisputeEntry | undefined,
    checkInStatus: "verified" | "pending_flavor" | "voided",
  ): DisputeMutationResult {
    if (existing === undefined || existing.status !== "open") {
      throw new ValidationError("Only an open Dispute can be cleared", {
        outcome: ["No open Dispute exists on this Check-In"],
      });
    }
    const cleared = applyDisputeResolution(toPlainDispute(existing), "cleared");
    this.disputes.set(key, { ...cleared, checkInId: existing.checkInId, clubId: existing.clubId });
    return { dispute: cleared, checkInStatus };
  }

  public async resolveDispute(input: ResolveDisputePortInput): Promise<DisputeMutationResult> {
    const key = disputeKey(input.clubId, input.checkInId);
    const checkIn = this.clubsRepo.findCheckInById(input.checkInId);
    const existing = this.disputes.get(key);
    if (input.outcome === "cleared") {
      return this.clearOpenDispute(key, existing, checkIn?.status ?? "verified");
    }
    if (checkIn?.status === "voided") {
      throw new ValidationError("Check-In is already voided", {
        checkInId: ["Check-In is already voided"],
      });
    }
    const saved: FakeDisputeEntry =
      existing?.status === "open"
        ? {
            ...applyDisputeResolution(toPlainDispute(existing), "voided"),
            checkInId: input.checkInId,
            clubId: input.clubId,
          }
        : {
            clubId: input.clubId,
            checkInId: input.checkInId,
            id: input.id,
            raisedBy: input.adminId,
            reason: input.reason ?? "Voided by Club admin",
            voterIds: [input.adminId],
            votesNeeded: input.votesNeeded,
            expiresAt: input.expiresAt,
            status: "voided",
          };
    this.disputes.set(key, saved);
    this.clubsRepo.markCheckInVoided(input.checkInId);
    return { dispute: toPlainDispute(saved), checkInStatus: "voided" };
  }
}
