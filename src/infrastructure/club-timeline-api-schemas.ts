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

const TimelineCheckInViewSchema = StoredCheckInResponseSchema.extend({
  photoUrl: z
    .string()
    .nullable()
    .transform((url) => pickSafeHttpUrl(url)),
  reactions: ReactionSummarySchema,
  comments: z.array(CommentPayloadSchema),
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
