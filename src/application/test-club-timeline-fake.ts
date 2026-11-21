import {
  groupReactionsForCheckIn,
  type CheckInCommentRecord,
  type CheckInReactionRecord,
  type ClubChatMessage,
} from "@/domain/timeline";
import type { Comment, ReactionKind } from "@/types/domain";
import type { ClubTimelineRepository } from "./ports";
import type { FakeClubRepository } from "./test-club-fake";

/** In-memory ClubTimelineRepository fake backed by FakeClubRepository shares. */
export class FakeClubTimelineRepository implements ClubTimelineRepository {
  public readonly messages: ClubChatMessage[] = [];
  public readonly reactions: CheckInReactionRecord[] = [];
  public readonly comments: CheckInCommentRecord[] = [];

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
    return {
      added,
      reactions: groupReactionsForCheckIn(this.reactions, input.checkInId),
    };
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
}
