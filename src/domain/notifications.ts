import { z } from "zod";
import type { Member, NotificationKind, NotificationPrefs } from "@/types/domain";
export {
  formatNotificationContent,
  type FormattedNotification,
  type NotificationEvent,
  type PushPayload,
} from "./notification-formatting";

export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  "check_in",
  "dispute",
  "reaction",
  "mention",
  "recap",
] as const;

export const DEFAULT_SERVER_NOTIFICATION_PREFS: NotificationPrefs = {
  check_in: true,
  dispute: true,
  reaction: true,
  mention: true,
  recap: true,
};

export const NotificationKindSchema = z.enum([
  "check_in",
  "dispute",
  "reaction",
  "mention",
  "recap",
]);

export const NotificationPrefsSchema = z.object({
  check_in: z.boolean(),
  dispute: z.boolean(),
  reaction: z.boolean(),
  mention: z.boolean(),
  recap: z.boolean(),
});

export const UpdateNotificationPrefsInputSchema = NotificationPrefsSchema.partial().refine(
  (data) => NOTIFICATION_KINDS.some((kind) => data[kind] !== undefined),
  { message: "Provide at least one notification preference to update" },
);

export type UpdateNotificationPrefsInput = z.infer<typeof UpdateNotificationPrefsInputSchema>;

const PRIVATE_IPV4_CHECKS: readonly ((a: number, b: number) => boolean)[] = [
  (a) => a === 0 || a === 10 || a === 127,
  (a, b) => a === 169 && b === 254,
  (a, b) => a === 172 && b >= 16 && b <= 31,
  (a, b) => a === 192 && b === 168,
  (a, b) => a === 100 && b >= 64 && b <= 127,
];

function isPrivateIpv4Host(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) return false;
  const nums = parts.map(Number);
  const a = nums[0];
  const b = nums[1];
  if (a === undefined || b === undefined) return true;
  return PRIVATE_IPV4_CHECKS.some((match) => match(a, b));
}

function isRestrictedPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (!host.includes(".") || host.startsWith("[")) return true;
  return isPrivateIpv4Host(host);
}

/** Validates that a Web Push endpoint is an HTTPS public internet URL (blocking SSRF targets). */
export function isSafePushEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username !== "" || parsed.password !== "") return false;
    if (parsed.port !== "" && parsed.port !== "443") return false;
    return !isRestrictedPushHost(parsed.hostname);
  } catch {
    return false;
  }
}

const PushEndpointSchema = z
  .string()
  .trim()
  .url("Push endpoint must be a valid URL")
  .max(2048, "Push endpoint is too long")
  .refine(isSafePushEndpointUrl, "Push endpoint must be a public HTTPS URL");

export const PushSubscriptionKeysSchema = z.object({
  p256dh: z
    .string()
    .trim()
    .min(20, "Invalid p256dh key")
    .max(256, "Invalid p256dh key")
    .regex(/^[A-Za-z0-9_-]+={0,2}$/, "p256dh key must be base64url encoded"),
  auth: z
    .string()
    .trim()
    .min(12, "Invalid auth secret")
    .max(128, "Invalid auth secret")
    .regex(/^[A-Za-z0-9_-]+={0,2}$/, "auth secret must be base64url encoded"),
});

export const SubscribePushInputSchema = z.object({
  endpoint: PushEndpointSchema,
  keys: PushSubscriptionKeysSchema,
  userAgent: z.string().trim().max(256).nullable().optional(),
});

export type SubscribePushInput = z.infer<typeof SubscribePushInputSchema>;

export const UnsubscribePushInputSchema = z.object({
  endpoint: PushEndpointSchema,
});

export const MarkNotificationsReadInputSchema = z.object({
  ids: z
    .array(z.string().trim().uuid("Notification ID must be a valid UUID"))
    .min(1)
    .max(100)
    .optional(),
});

export interface PushSubscriptionRecord {
  readonly id: string;
  readonly memberId: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly userAgent: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NotificationRecord {
  readonly id: string;
  readonly memberId: string;
  readonly kind: NotificationKind;
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly dedupeKey: string | null;
  readonly read: boolean;
  readonly postedAt: string;
}

export interface NotificationsInboxView {
  readonly notifications: readonly NotificationRecord[];
  readonly prefs: NotificationPrefs;
  readonly unreadCount: number;
  readonly pushSubscriptionCount: number;
  readonly pushConfigured: boolean;
  readonly vapidPublicKey: string | null;
}

function normalizeHandleToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "_")
    .replace(/(^_|_$)/g, "");
}

/** Extracts lowercase deduplicated `@handle` mention tokens from a chat message body. */
export function extractMentionTokens(body: string): readonly string[] {
  const matches = body.matchAll(/(?:^|\s)@([a-zA-Z0-9_.-]{2,32})/g);
  const unique = new Set<string>();
  for (const match of matches) {
    const token = match[1]?.toLowerCase().replace(/[.,-]+$/, "");
    if (token !== undefined && token.length >= 2) unique.add(token);
  }
  return [...unique];
}

/** Matches `@handle` or normalized displayName tokens to Member IDs, excluding actorId. */
export function resolveMentionedMemberIds(
  body: string,
  members: readonly Pick<Member, "id" | "handle" | "displayName">[],
  actorId?: string,
): readonly string[] {
  const tokens = extractMentionTokens(body);
  if (tokens.length === 0) return [];
  const tokenSet = new Set(tokens);
  const resolved: string[] = [];
  for (const member of members) {
    if (actorId !== undefined && member.id === actorId) continue;
    const handle = member.handle.trim().toLowerCase();
    const normalizedName = normalizeHandleToken(member.displayName);
    if (tokenSet.has(handle) || tokenSet.has(normalizedName)) {
      resolved.push(member.id);
    }
  }
  return resolved;
}

/** Filters candidate recipient IDs by actor exclusion, deduplication, and notification preferences. */
export function filterEligibleRecipients(input: {
  readonly recipientIds: readonly string[];
  readonly actorId: string | null;
  readonly kind: NotificationKind;
  readonly prefsByMember: ReadonlyMap<string, NotificationPrefs>;
}): readonly string[] {
  const unique = new Set<string>();
  for (const memberId of input.recipientIds) {
    if (input.actorId !== null && memberId === input.actorId) continue;
    const prefs = input.prefsByMember.get(memberId) ?? DEFAULT_SERVER_NOTIFICATION_PREFS;
    if (prefs[input.kind]) unique.add(memberId);
  }
  return [...unique];
}

/** Merges partial notification preference updates onto an existing NotificationPrefs object. */
export function mergeNotificationPrefs(
  base: NotificationPrefs,
  patch: UpdateNotificationPrefsInput,
): NotificationPrefs {
  return {
    check_in: patch.check_in ?? base.check_in,
    dispute: patch.dispute ?? base.dispute,
    reaction: patch.reaction ?? base.reaction,
    mention: patch.mention ?? base.mention,
    recap: patch.recap ?? base.recap,
  };
}

/** Decodes a base64url VAPID key string into a concrete ArrayBuffer-backed Uint8Array. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const normalized = base64Url.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = globalThis.atob(`${normalized}${padding}`);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
