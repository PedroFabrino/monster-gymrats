import { z } from "zod";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/application/errors";
import type {
  ClubTimelineRepository,
  DisputeMutationResult,
  OpenDisputePortInput,
  ResolveDisputePortInput,
  VoteDisputePortInput,
} from "@/application/ports";
import {
  groupReactionsForCheckIn,
  type CheckInCommentRecord,
  type CheckInDisputeRecord,
  type CheckInReactionRecord,
  type ClubChatMessage,
} from "@/domain/timeline";
import type { Comment, ReactionKind } from "@/types/domain";
import { mapDisputeRows, mapDisputeRpcRow } from "./club-dispute-store";
import {
  mapCommentRows,
  mapMessageRows,
  mapReactionRows,
  mapSingleCommentRow,
  mapSingleMessageRow,
  type ClubTimelineTableStore,
  type TimelineRowResult,
} from "./club-timeline-store";

function unwrap(result: TimelineRowResult, context: string): unknown {
  if (result.error !== null) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}

function unwrapDisputeMutation(result: TimelineRowResult, context: string): DisputeMutationResult {
  if (result.error === null) return mapDisputeRpcRow(result.data);
  if (result.error.code === "42501") throw new UnauthorizedError(result.error.message);
  if (result.error.code === "P0002" || result.error.code === "22P02") {
    throw new NotFoundError(result.error.message);
  }
  if (result.error.code === "22023") throw new ValidationError(result.error.message, {});
  throw new Error(`${context}: ${result.error.message}`);
}

/** Supabase-backed repository for Club Timeline chat messages, reactions, and comments. */
export class SupabaseClubTimelineRepository implements ClubTimelineRepository {
  public constructor(private readonly store: ClubTimelineTableStore) {}

  public async isCheckInSharedToClub(checkInId: string, clubId: string): Promise<boolean> {
    const result = await this.store.findSharedRow(checkInId, clubId);
    if (result.error !== null) {
      if (result.error.code === "22P02") return false;
      throw new Error(`Failed to verify Club Check-In share: ${result.error.message}`);
    }
    return result.data !== null;
  }

  public async listMessages(clubId: string): Promise<readonly ClubChatMessage[]> {
    const data = unwrap(await this.store.listMessageRows(clubId), "Failed to load Club chat");
    return mapMessageRows(data);
  }

  public async createMessage(message: ClubChatMessage): Promise<ClubChatMessage> {
    const data = unwrap(
      await this.store.insertMessageRow(message),
      "Failed to send Club chat message",
    );
    return mapSingleMessageRow(data);
  }

  public async listReactionsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInReactionRecord[]> {
    if (checkInIds.length === 0) return [];
    const data = unwrap(
      await this.store.listReactionRows(checkInIds),
      "Failed to load Check-In reactions",
    );
    return mapReactionRows(data);
  }

  public async toggleReaction(input: {
    readonly checkInId: string;
    readonly memberId: string;
    readonly kind: ReactionKind;
  }): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }> {
    const data = unwrap(
      await this.store.toggleReactionRpc({ checkInId: input.checkInId, kind: input.kind }),
      "Failed to toggle Check-In reaction",
    );
    const added = z.boolean().parse(data);
    const updated = await this.listReactionsForCheckIns([input.checkInId]);
    return { added, reactions: groupReactionsForCheckIn(updated, input.checkInId) };
  }

  public async listCommentsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInCommentRecord[]> {
    if (checkInIds.length === 0) return [];
    const data = unwrap(
      await this.store.listCommentRows(checkInIds),
      "Failed to load Check-In comments",
    );
    return mapCommentRows(data);
  }

  public async createComment(record: CheckInCommentRecord): Promise<Comment> {
    const data = unwrap(await this.store.insertCommentRow(record), "Failed to post comment");
    return mapSingleCommentRow(data);
  }

  public async listDisputesForCheckIns(
    clubId: string,
    checkInIds: readonly string[],
  ): Promise<readonly CheckInDisputeRecord[]> {
    if (checkInIds.length === 0) return [];
    const disputesData = unwrap(
      await this.store.listDisputeRows(clubId, checkInIds),
      "Failed to load Check-In disputes",
    );
    const disputeIds = z
      .array(z.object({ id: z.string() }))
      .parse(disputesData)
      .map((row) => row.id);
    if (disputeIds.length === 0) return [];
    const votesData = unwrap(
      await this.store.listDisputeVoteRows(disputeIds),
      "Failed to load Check-In dispute votes",
    );
    return mapDisputeRows(disputesData, votesData);
  }

  public async openDispute(input: OpenDisputePortInput): Promise<DisputeMutationResult> {
    const res = await this.store.openDisputeRpc(input);
    return unwrapDisputeMutation(res, "Failed to open Dispute");
  }

  public async voteDispute(input: VoteDisputePortInput): Promise<DisputeMutationResult> {
    const res = await this.store.voteDisputeRpc(input);
    return unwrapDisputeMutation(res, "Failed to vote on Dispute");
  }

  public async resolveDispute(input: ResolveDisputePortInput): Promise<DisputeMutationResult> {
    const res = await this.store.resolveDisputeRpc(input);
    return unwrapDisputeMutation(res, "Failed to resolve Dispute");
  }
}
