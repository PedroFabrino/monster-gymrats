import type {
  CheckInCommentRecord,
  CheckInDisputeRecord,
  CheckInReactionRecord,
  ClubChatMessage,
  ClubTimelineView,
} from "@/domain/timeline";
import type { CheckInStatus, Comment, Dispute, ReactionKind } from "@/types/domain";

/** "timeline" changes affect only feed items; "standings" also affect Club and Challenge totals. */
export type TimelineChangeScope = "timeline" | "standings";

export interface DisputeMutationResult {
  readonly dispute: Dispute;
  readonly checkInStatus: CheckInStatus;
}

export type DisputeMutationOutcome =
  | ({ readonly ok: true } & DisputeMutationResult)
  | { readonly ok: false; readonly message: string };

export interface OpenDisputePortInput {
  readonly id: string;
  readonly clubId: string;
  readonly checkInId: string;
  readonly raisedBy: string;
  readonly reason: string;
  readonly votesNeeded: number;
  readonly nowIso: string;
  readonly expiresAt: string;
}

export interface VoteDisputePortInput {
  readonly clubId: string;
  readonly checkInId: string;
  readonly voterId: string;
  readonly nowIso: string;
}

export interface ResolveDisputePortInput {
  readonly id: string;
  readonly clubId: string;
  readonly checkInId: string;
  readonly adminId: string;
  readonly outcome: "cleared" | "voided";
  readonly reason?: string | undefined;
  readonly votesNeeded: number;
  readonly nowIso: string;
  readonly expiresAt: string;
}

export interface ClubTimelineRepository {
  isCheckInSharedToClub(checkInId: string, clubId: string): Promise<boolean>;
  listMessages(clubId: string): Promise<readonly ClubChatMessage[]>;
  createMessage(message: ClubChatMessage): Promise<ClubChatMessage>;
  listReactionsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInReactionRecord[]>;
  toggleReaction(input: {
    readonly checkInId: string;
    readonly memberId: string;
    readonly kind: ReactionKind;
  }): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }>;
  listCommentsForCheckIns(checkInIds: readonly string[]): Promise<readonly CheckInCommentRecord[]>;
  createComment(record: CheckInCommentRecord): Promise<Comment>;
  listDisputesForCheckIns(
    clubId: string,
    checkInIds: readonly string[],
  ): Promise<readonly CheckInDisputeRecord[]>;
  openDispute(input: OpenDisputePortInput): Promise<DisputeMutationResult>;
  voteDispute(input: VoteDisputePortInput): Promise<DisputeMutationResult>;
  resolveDispute(input: ResolveDisputePortInput): Promise<DisputeMutationResult>;
}

export type ClubTimelineOutcome =
  | { readonly ok: true; readonly timeline: ClubTimelineView }
  | { readonly ok: false; readonly message: string };

export type ClubChatMessageOutcome =
  | { readonly ok: true; readonly message: ClubChatMessage }
  | { readonly ok: false; readonly message: string };

export type ToggleReactionOutcome =
  | {
      readonly ok: true;
      readonly added: boolean;
      readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
    }
  | { readonly ok: false; readonly message: string };

export type AddCommentOutcome =
  | { readonly ok: true; readonly comment: Comment }
  | { readonly ok: false; readonly message: string };

export interface BrowserClubTimelineGateway {
  getTimeline(clubId: string, signal?: AbortSignal): Promise<ClubTimelineOutcome>;
  sendChatMessage(
    clubId: string,
    body: string,
    signal?: AbortSignal,
  ): Promise<ClubChatMessageOutcome>;
  toggleReaction(
    input: { readonly clubId: string; readonly checkInId: string; readonly kind: ReactionKind },
    signal?: AbortSignal,
  ): Promise<ToggleReactionOutcome>;
  addComment(
    input: { readonly clubId: string; readonly checkInId: string; readonly body: string },
    signal?: AbortSignal,
  ): Promise<AddCommentOutcome>;
  openDispute(
    input: { readonly clubId: string; readonly checkInId: string; readonly reason: string },
    signal?: AbortSignal,
  ): Promise<DisputeMutationOutcome>;
  voteDispute(
    input: { readonly clubId: string; readonly checkInId: string },
    signal?: AbortSignal,
  ): Promise<DisputeMutationOutcome>;
  resolveDispute(
    input: {
      readonly clubId: string;
      readonly checkInId: string;
      readonly outcome: "cleared" | "voided";
      readonly reason?: string;
    },
    signal?: AbortSignal,
  ): Promise<DisputeMutationOutcome>;
  subscribeClubTimeline(clubId: string, onChange: (scope: TimelineChangeScope) => void): () => void;
}
