import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { NewNotificationInput } from "@/application/notification-ports";
import {
  DEFAULT_SERVER_NOTIFICATION_PREFS,
  NotificationKindSchema,
  type NotificationRecord,
  type PushSubscriptionRecord,
} from "@/domain/notifications";
import type { NotificationPrefs } from "@/types/domain";

export interface NotificationRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

const NotificationRowSchema = z.object({
  id: z.string(),
  member_id: z.string(),
  kind: NotificationKindSchema,
  title: z.string(),
  body: z.string(),
  url: z.string(),
  dedupe_key: z.string().nullable(),
  read: z.boolean(),
  posted_at: z.string(),
});

const PrefsRowSchema = z.object({
  member_id: z.string().optional(),
  check_in: z.boolean(),
  dispute: z.boolean(),
  reaction: z.boolean(),
  mention: z.boolean(),
  recap: z.boolean(),
});

const SubscriptionRowSchema = z.object({
  id: z.string(),
  member_id: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth_secret: z.string(),
  user_agent: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export interface NotificationTableStore {
  listNotificationRows(memberId: string, limit: number): Promise<NotificationRowResult>;
  findPreferenceRow(memberId: string): Promise<NotificationRowResult>;
  upsertPreferenceRow(memberId: string, prefs: NotificationPrefs): Promise<NotificationRowResult>;
  listSubscriptionRows(memberId: string): Promise<NotificationRowResult>;
  upsertSubscriptionRow(input: {
    readonly id: string;
    readonly memberId: string;
    readonly endpoint: string;
    readonly p256dh: string;
    readonly auth: string;
    readonly userAgent: string | null;
    readonly nowIso: string;
  }): Promise<NotificationRowResult>;
  deleteOwnSubscriptionRow(memberId: string, endpoint: string): Promise<NotificationRowResult>;
  deleteSubscriptionByEndpointRow(endpoint: string): Promise<NotificationRowResult>;
  markNotificationRowsRead(
    memberId: string,
    ids?: readonly string[],
  ): Promise<NotificationRowResult>;
  listAdminPreferenceRows(memberIds: readonly string[]): Promise<NotificationRowResult>;
  listAdminSubscriptionRows(memberIds: readonly string[]): Promise<NotificationRowResult>;
  insertDedupedNotificationRows(
    items: readonly NewNotificationInput[],
  ): Promise<NotificationRowResult>;
  insertStandardNotificationRows(
    items: readonly NewNotificationInput[],
  ): Promise<NotificationRowResult>;
}

const NOTIF_COLS = "id, member_id, kind, title, body, url, dedupe_key, read, posted_at";
const PREFS_COLS = "member_id, check_in, dispute, reaction, mention, recap";
const SUB_COLS = "id, member_id, endpoint, p256dh, auth_secret, user_agent, created_at, updated_at";

function toInsertRows(items: readonly NewNotificationInput[]) {
  return items.map((item) => ({
    id: item.id,
    member_id: item.memberId,
    kind: item.kind,
    title: item.title,
    body: item.body,
    url: item.url,
    dedupe_key: item.dedupeKey,
    read: false,
    posted_at: item.postedAt,
  }));
}

function upsertPreferenceQuery(client: SupabaseClient, memberId: string, prefs: NotificationPrefs) {
  return client
    .from("notification_preferences")
    .upsert(
      { member_id: memberId, ...prefs, updated_at: new Date().toISOString() },
      { onConflict: "member_id" },
    )
    .select(PREFS_COLS)
    .single();
}

function createMemberInboxAndPrefsStore(client: SupabaseClient) {
  return {
    listNotificationRows: (memberId: string, limit: number) =>
      Promise.resolve(
        client
          .from("member_notifications")
          .select(NOTIF_COLS)
          .eq("member_id", memberId)
          .order("posted_at", { ascending: false })
          .limit(limit),
      ),
    findPreferenceRow: (memberId: string) =>
      Promise.resolve(
        client
          .from("notification_preferences")
          .select(PREFS_COLS)
          .eq("member_id", memberId)
          .maybeSingle(),
      ),
    upsertPreferenceRow: (memberId: string, prefs: NotificationPrefs) =>
      Promise.resolve(upsertPreferenceQuery(client, memberId, prefs)),
    markNotificationRowsRead: (memberId: string, ids?: readonly string[]) => {
      if (ids !== undefined && ids.length === 0) return Promise.resolve({ data: [], error: null });
      const base = client
        .from("member_notifications")
        .update({ read: true })
        .eq("member_id", memberId)
        .eq("read", false);
      const query = ids !== undefined ? base.in("id", ids) : base;
      return Promise.resolve(query.select("id"));
    },
  };
}

interface UpsertPushRowInput {
  readonly id: string;
  readonly memberId: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly userAgent: string | null;
  readonly nowIso: string;
}

function createMemberPushStore(client: SupabaseClient) {
  return {
    listSubscriptionRows: (memberId: string) =>
      Promise.resolve(client.from("push_subscriptions").select(SUB_COLS).eq("member_id", memberId)),
    upsertSubscriptionRow: (input: UpsertPushRowInput) =>
      Promise.resolve(
        client
          .from("push_subscriptions")
          .upsert(
            {
              id: input.id,
              member_id: input.memberId,
              endpoint: input.endpoint,
              p256dh: input.p256dh,
              auth_secret: input.auth,
              user_agent: input.userAgent,
              updated_at: input.nowIso,
            },
            { onConflict: "member_id,endpoint" },
          )
          .select(SUB_COLS)
          .single(),
      ),
    deleteOwnSubscriptionRow: (memberId: string, endpoint: string) =>
      Promise.resolve(
        client
          .from("push_subscriptions")
          .delete()
          .eq("member_id", memberId)
          .eq("endpoint", endpoint)
          .select("id"),
      ),
  };
}

function createMemberStore(client: SupabaseClient) {
  return { ...createMemberInboxAndPrefsStore(client), ...createMemberPushStore(client) };
}

function adminInsertDeduped(
  adminClient: SupabaseClient | null,
  items: readonly NewNotificationInput[],
): Promise<NotificationRowResult> {
  if (adminClient === null || items.length === 0) return Promise.resolve({ data: [], error: null });
  return Promise.resolve(
    adminClient
      .from("member_notifications")
      .upsert(toInsertRows(items), { onConflict: "member_id,dedupe_key", ignoreDuplicates: true })
      .select(NOTIF_COLS),
  );
}

function adminInsertStandard(
  adminClient: SupabaseClient | null,
  items: readonly NewNotificationInput[],
): Promise<NotificationRowResult> {
  if (adminClient === null || items.length === 0) return Promise.resolve({ data: [], error: null });
  return Promise.resolve(
    adminClient.from("member_notifications").insert(toInsertRows(items)).select(NOTIF_COLS),
  );
}

function createAdminStore(adminClient: SupabaseClient | null) {
  return {
    listAdminPreferenceRows: (memberIds: readonly string[]) =>
      adminClient === null || memberIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : Promise.resolve(
            adminClient
              .from("notification_preferences")
              .select(PREFS_COLS)
              .in("member_id", memberIds),
          ),
    listAdminSubscriptionRows: (memberIds: readonly string[]) =>
      adminClient === null || memberIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : Promise.resolve(
            adminClient.from("push_subscriptions").select(SUB_COLS).in("member_id", memberIds),
          ),
    insertDedupedNotificationRows: (items: readonly NewNotificationInput[]) =>
      adminInsertDeduped(adminClient, items),
    insertStandardNotificationRows: (items: readonly NewNotificationInput[]) =>
      adminInsertStandard(adminClient, items),
    deleteSubscriptionByEndpointRow: (endpoint: string) =>
      adminClient === null
        ? Promise.resolve({ data: [], error: null })
        : Promise.resolve(clientDeleteByEndpoint(adminClient, endpoint)),
  };
}

function clientDeleteByEndpoint(adminClient: SupabaseClient, endpoint: string) {
  return adminClient.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

/** Wraps user-scoped and service-role Supabase clients into a narrow NotificationTableStore. */
export function createSupabaseNotificationTableStore(
  userClient: SupabaseClient,
  adminClient: SupabaseClient | null,
): NotificationTableStore {
  return { ...createMemberStore(userClient), ...createAdminStore(adminClient) };
}

export function mapNotificationRows(raw: unknown): readonly NotificationRecord[] {
  return z
    .array(NotificationRowSchema)
    .parse(raw)
    .map((r) => ({
      id: r.id,
      memberId: r.member_id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      url: r.url,
      dedupeKey: r.dedupe_key,
      read: r.read,
      postedAt: r.posted_at,
    }));
}

export function mapPreferenceRow(raw: unknown): NotificationPrefs {
  if (raw === null || raw === undefined) return DEFAULT_SERVER_NOTIFICATION_PREFS;
  const r = PrefsRowSchema.parse(raw);
  return {
    check_in: r.check_in,
    dispute: r.dispute,
    reaction: r.reaction,
    mention: r.mention,
    recap: r.recap,
  };
}

export function mapPreferenceRowsMap(raw: unknown): ReadonlyMap<string, NotificationPrefs> {
  const rows = z.array(PrefsRowSchema).parse(raw);
  const map = new Map<string, NotificationPrefs>();
  for (const r of rows) {
    if (r.member_id === undefined) continue;
    map.set(r.member_id, {
      check_in: r.check_in,
      dispute: r.dispute,
      reaction: r.reaction,
      mention: r.mention,
      recap: r.recap,
    });
  }
  return map;
}

export function mapSubscriptionRow(raw: unknown): PushSubscriptionRecord {
  const r = SubscriptionRowSchema.parse(raw);
  return {
    id: r.id,
    memberId: r.member_id,
    endpoint: r.endpoint,
    p256dh: r.p256dh,
    auth: r.auth_secret,
    userAgent: r.user_agent,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapSubscriptionRows(raw: unknown): readonly PushSubscriptionRecord[] {
  return z.array(z.unknown()).parse(raw).map(mapSubscriptionRow);
}
