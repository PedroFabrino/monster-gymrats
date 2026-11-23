import { z } from "zod";
import { NotificationKindSchema, NotificationPrefsSchema } from "@/domain/notifications";

export const NotificationRecordSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  kind: NotificationKindSchema,
  title: z.string(),
  body: z.string(),
  url: z.string(),
  dedupeKey: z.string().nullable(),
  read: z.boolean(),
  postedAt: z.string(),
});

export const NotificationsInboxSuccessSchema = z.object({
  notifications: z.array(NotificationRecordSchema),
  prefs: NotificationPrefsSchema,
  unreadCount: z.number().int().min(0),
  pushSubscriptionCount: z.number().int().min(0),
  pushConfigured: z.boolean(),
  vapidPublicKey: z.string().nullable(),
});

export const NotificationPrefsSuccessSchema = z.object({
  prefs: NotificationPrefsSchema,
});

export const PushSubscriptionSuccessSchema = z.object({
  subscribed: z.boolean(),
});
