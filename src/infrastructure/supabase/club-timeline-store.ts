import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  ReactionKindSchema,
  type CheckInCommentRecord,
  type CheckInReactionRecord,
  type ClubChatMessage,
} from "@/domain/timeline";
import type { Comment, ReactionKind } from "@/types/domain";
import { createClubDisputeStore, type ClubDisputeStore } from "./club-dispute-store";

export interface TimelineRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

const MessageRowSchema = z.object({
  id: z.string(),
  club_id: z.string(),
  member_id: z.string(),
  body: z.string(),
  posted_at: z.string(),
});

const ReactionRowSchema = z.object({
  check_in_id: z.string(),
  member_id: z.string(),
  kind: ReactionKindSchema,
});

const CommentRowSchema = z.object({
  id: z.string(),
  check_in_id: z.string(),
  member_id: z.string(),
  body: z.string(),
  posted_at: z.string(),
});

export interface ClubTimelineTableStore extends ClubDisputeStore {
  findSharedRow(checkInId: string, clubId: string): Promise<TimelineRowResult>;
  listMessageRows(clubId: string): Promise<TimelineRowResult>;
  insertMessageRow(message: ClubChatMessage): Promise<TimelineRowResult>;
  listReactionRows(checkInIds: readonly string[]): Promise<TimelineRowResult>;
  toggleReactionRpc(input: {
    readonly checkInId: string;
    readonly kind: ReactionKind;
  }): Promise<TimelineRowResult>;
  listCommentRows(checkInIds: readonly string[]): Promise<TimelineRowResult>;
  insertCommentRow(record: CheckInCommentRecord): Promise<TimelineRowResult>;
}

const MSG_COLS = "id, club_id, member_id, body, posted_at";
const COMMENT_COLS = "id, check_in_id, member_id, body, posted_at";

function createClubFeedStore(client: SupabaseClient) {
  return {
    findSharedRow: (checkInId: string, clubId: string) =>
      Promise.resolve(
        client
          .from("group_shares")
          .select("check_in_id")
          .eq("target_type", "club")
          .eq("target_id", clubId)
          .eq("check_in_id", checkInId)
          .maybeSingle(),
      ),
    listMessageRows: (clubId: string) =>
      Promise.resolve(
        client
          .from("club_messages")
          .select(MSG_COLS)
          .eq("club_id", clubId)
          .order("posted_at", { ascending: true }),
      ),
    insertMessageRow: (message: ClubChatMessage) =>
      Promise.resolve(
        client
          .from("club_messages")
          .insert({
            id: message.id,
            club_id: message.clubId,
            member_id: message.memberId,
            body: message.body,
            posted_at: message.postedAt,
          })
          .select(MSG_COLS)
          .single(),
      ),
  };
}

function createReactionStore(client: SupabaseClient) {
  return {
    listReactionRows: (checkInIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("check_in_reactions")
          .select("check_in_id, member_id, kind")
          .in("check_in_id", checkInIds),
      ),
    toggleReactionRpc: (input: { readonly checkInId: string; readonly kind: ReactionKind }) =>
      Promise.resolve(
        client.rpc("toggle_check_in_reaction", {
          p_check_in_id: input.checkInId,
          p_kind: input.kind,
        }),
      ),
  };
}

function createCommentStore(client: SupabaseClient) {
  return {
    listCommentRows: (checkInIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("check_in_comments")
          .select(COMMENT_COLS)
          .in("check_in_id", checkInIds)
          .order("posted_at", { ascending: true }),
      ),
    insertCommentRow: (record: CheckInCommentRecord) =>
      Promise.resolve(
        client
          .from("check_in_comments")
          .insert({
            id: record.id,
            check_in_id: record.checkInId,
            member_id: record.memberId,
            body: record.body,
            posted_at: record.postedAt,
          })
          .select(COMMENT_COLS)
          .single(),
      ),
  };
}

/** Wraps a SupabaseClient in a narrow ClubTimelineTableStore boundary. */
export function createSupabaseClubTimelineTableStore(
  client: SupabaseClient,
): ClubTimelineTableStore {
  return {
    ...createClubFeedStore(client),
    ...createReactionStore(client),
    ...createCommentStore(client),
    ...createClubDisputeStore(client),
  };
}

export function mapMessageRows(raw: unknown): readonly ClubChatMessage[] {
  return z
    .array(MessageRowSchema)
    .parse(raw)
    .map((r) => ({
      id: r.id,
      clubId: r.club_id,
      memberId: r.member_id,
      body: r.body,
      postedAt: r.posted_at,
    }));
}

export function mapSingleMessageRow(raw: unknown): ClubChatMessage {
  const r = MessageRowSchema.parse(raw);
  return {
    id: r.id,
    clubId: r.club_id,
    memberId: r.member_id,
    body: r.body,
    postedAt: r.posted_at,
  };
}

export function mapReactionRows(raw: unknown): readonly CheckInReactionRecord[] {
  return z
    .array(ReactionRowSchema)
    .parse(raw)
    .map((r) => ({ checkInId: r.check_in_id, memberId: r.member_id, kind: r.kind }));
}

export function mapCommentRows(raw: unknown): readonly CheckInCommentRecord[] {
  return z
    .array(CommentRowSchema)
    .parse(raw)
    .map((r) => ({
      id: r.id,
      checkInId: r.check_in_id,
      memberId: r.member_id,
      body: r.body,
      postedAt: r.posted_at,
    }));
}

export function mapSingleCommentRow(raw: unknown): Comment {
  const r = CommentRowSchema.parse(raw);
  return { id: r.id, memberId: r.member_id, body: r.body, postedAt: r.posted_at };
}
