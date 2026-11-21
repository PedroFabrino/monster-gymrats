import { z } from "zod";
import type { ClubTimelineRepository } from "@/application/ports";
import {
  groupReactionsForCheckIn,
  type CheckInCommentRecord,
  type CheckInReactionRecord,
  type ClubChatMessage,
} from "@/domain/timeline";
import type { Comment, ReactionKind } from "@/types/domain";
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
}
