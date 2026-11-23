import { z } from "zod";
import { pickSafeHttpUrl } from "@/domain/url";
import { StoredCheckInResponseSchema } from "./checkin-api-schemas";
import { MemberPayloadSchema } from "./club-api-schemas";

const CommentPayloadSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  body: z.string(),
  postedAt: z.string(),
});

const ReactionSummarySchema = z.object({
  bolt: z.array(z.string()),
  heart: z.array(z.string()),
  siren: z.array(z.string()),
});

const DisputePayloadSchema = z.object({
  id: z.string(),
  raisedBy: z.string(),
  reason: z.string(),
  voterIds: z.array(z.string()),
  votesNeeded: z.number().int().min(2),
  expiresAt: z.string(),
  status: z.enum(["open", "cleared", "voided"]),
});

const TimelineCheckInViewSchema = StoredCheckInResponseSchema.extend({
  photoUrl: z
    .string()
    .nullable()
    .transform((url) => pickSafeHttpUrl(url)),
  reactions: ReactionSummarySchema,
  comments: z.array(CommentPayloadSchema),
  dispute: DisputePayloadSchema.nullable(),
});

const TimelineItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("check_in"),
    id: z.string(),
    postedAt: z.string(),
    checkIn: TimelineCheckInViewSchema,
  }),
  z.object({
    kind: z.literal("chat"),
    id: z.string(),
    postedAt: z.string(),
    memberId: z.string(),
    body: z.string(),
  }),
  z.object({
    kind: z.literal("system"),
    id: z.string(),
    postedAt: z.string(),
    body: z.string(),
  }),
]);

export const ClubTimelineSuccessSchema = z.object({
  clubId: z.string(),
  members: z.array(MemberPayloadSchema),
  items: z.array(TimelineItemSchema),
});

export const ClubChatMessageSuccessSchema = z.object({
  message: z.object({
    id: z.string(),
    clubId: z.string(),
    memberId: z.string(),
    body: z.string(),
    postedAt: z.string(),
  }),
});

export const ToggleReactionSuccessSchema = z.object({
  added: z.boolean(),
  reactions: ReactionSummarySchema,
});

export const AddCommentSuccessSchema = z.object({
  comment: CommentPayloadSchema,
});

export const DisputeMutationSuccessSchema = z.object({
  dispute: DisputePayloadSchema,
  checkInStatus: z.enum(["verified", "pending_flavor", "voided"]),
});
