import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AddCommentOutcome,
  BrowserClubTimelineGateway,
  ClubChatMessageOutcome,
  ClubTimelineOutcome,
  DisputeMutationOutcome,
  ToggleReactionOutcome,
} from "@/application/ports";
import { fetchJsonGet, fetchJsonRequest } from "@/infrastructure/http";
import type { ReactionKind } from "@/types/domain";
import {
  AddCommentSuccessSchema,
  ClubChatMessageSuccessSchema,
  ClubTimelineSuccessSchema,
  DisputeMutationSuccessSchema,
  ToggleReactionSuccessSchema,
} from "./club-timeline-api-schemas";
import { createSupabaseBrowserClient } from "./supabase/browser-client";

export interface TimelineRealtimeSubscription {
  unsubscribe(): Promise<void>;
}

export interface TimelineRealtimeClientLike {
  subscribeClub(clubId: string, onEvent: () => void): TimelineRealtimeSubscription;
}

export interface BrowserClubTimelineGatewayOptions {
  readonly realtimeClientFactory?: () => TimelineRealtimeClientLike | null;
  readonly onRealtimeError?: (error: unknown) => void;
}

async function getTimeline(clubId: string, signal?: AbortSignal): Promise<ClubTimelineOutcome> {
  const res = await fetchJsonGet(
    `/api/clubs/${encodeURIComponent(clubId)}/timeline`,
    "Failed to load Club Timeline",
    signal,
  );
  if (!res.ok) return res;
  const parsed = ClubTimelineSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, timeline: parsed.data }
    : { ok: false, message: "Unexpected Club Timeline response" };
}

async function sendChatMessage(
  clubId: string,
  body: string,
  signal?: AbortSignal,
): Promise<ClubChatMessageOutcome> {
  const res = await fetchJsonRequest(`/api/clubs/${encodeURIComponent(clubId)}/timeline`, {
    method: "POST",
    body: { body },
    fallbackMessage: "Failed to send message",
    signal,
  });
  if (!res.ok) return res;
  const parsed = ClubChatMessageSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, message: parsed.data.message }
    : { ok: false, message: "Unexpected chat message response" };
}

async function toggleReaction(
  input: { readonly clubId: string; readonly checkInId: string; readonly kind: ReactionKind },
  signal?: AbortSignal,
): Promise<ToggleReactionOutcome> {
  const url = `/api/clubs/${encodeURIComponent(input.clubId)}/check-ins/${encodeURIComponent(input.checkInId)}/reactions`;
  const res = await fetchJsonRequest(url, {
    method: "POST",
    body: { kind: input.kind },
    fallbackMessage: "Failed to update reaction",
    signal,
  });
  if (!res.ok) return res;
  const parsed = ToggleReactionSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, added: parsed.data.added, reactions: parsed.data.reactions }
    : { ok: false, message: "Unexpected reaction response" };
}

async function addComment(
  input: { readonly clubId: string; readonly checkInId: string; readonly body: string },
  signal?: AbortSignal,
): Promise<AddCommentOutcome> {
  const url = `/api/clubs/${encodeURIComponent(input.clubId)}/check-ins/${encodeURIComponent(input.checkInId)}/comments`;
  const res = await fetchJsonRequest(url, {
    method: "POST",
    body: { body: input.body },
    fallbackMessage: "Failed to post comment",
    signal,
  });
  if (!res.ok) return res;
  const parsed = AddCommentSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, comment: parsed.data.comment }
    : { ok: false, message: "Unexpected comment response" };
}

async function sendDisputeRequest(input: {
  readonly url: string;
  readonly method: "POST" | "PATCH";
  readonly body: unknown;
  readonly fallbackMessage: string;
  readonly signal?: AbortSignal | undefined;
}): Promise<DisputeMutationOutcome> {
  const res = await fetchJsonRequest(input.url, {
    method: input.method,
    body: input.body,
    fallbackMessage: input.fallbackMessage,
    signal: input.signal,
  });
  if (!res.ok) return res;
  const parsed = DisputeMutationSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, dispute: parsed.data.dispute, checkInStatus: parsed.data.checkInStatus }
    : { ok: false, message: "Unexpected Dispute response" };
}

function disputeEndpoint(clubId: string, checkInId: string): string {
  return `/api/clubs/${encodeURIComponent(clubId)}/check-ins/${encodeURIComponent(checkInId)}/dispute`;
}

function openDispute(
  input: { readonly clubId: string; readonly checkInId: string; readonly reason: string },
  signal?: AbortSignal,
): Promise<DisputeMutationOutcome> {
  return sendDisputeRequest({
    url: disputeEndpoint(input.clubId, input.checkInId),
    method: "POST",
    body: { reason: input.reason },
    fallbackMessage: "Failed to open Dispute",
    signal,
  });
}

function voteDispute(
  input: { readonly clubId: string; readonly checkInId: string },
  signal?: AbortSignal,
): Promise<DisputeMutationOutcome> {
  return sendDisputeRequest({
    url: disputeEndpoint(input.clubId, input.checkInId),
    method: "PATCH",
    body: { action: "vote" },
    fallbackMessage: "Failed to vote on Dispute",
    signal,
  });
}

function resolveDispute(
  input: {
    readonly clubId: string;
    readonly checkInId: string;
    readonly outcome: "cleared" | "voided";
    readonly reason?: string;
  },
  signal?: AbortSignal,
): Promise<DisputeMutationOutcome> {
  return sendDisputeRequest({
    url: disputeEndpoint(input.clubId, input.checkInId),
    method: "PATCH",
    body: {
      action: "resolve",
      outcome: input.outcome,
      ...(input.reason === undefined ? {} : { reason: input.reason }),
    },
    fallbackMessage: "Failed to resolve Dispute",
    signal,
  });
}

function subscribeClubRealtimeChannel(client: SupabaseClient, clubId: string, onEvent: () => void) {
  return client
    .channel(`club-timeline:${clubId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "club_messages", filter: `club_id=eq.${clubId}` },
      onEvent,
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "group_shares",
        filter: `target_id=eq.${clubId}`,
      },
      (payload) => {
        if ("target_type" in payload.new && payload.new.target_type !== "club") return;
        onEvent();
      },
    )
    .on("postgres_changes", { event: "*", schema: "public", table: "check_in_reactions" }, onEvent)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "check_in_comments" },
      onEvent,
    )
    .on("postgres_changes", { event: "*", schema: "public", table: "check_in_disputes" }, onEvent)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "check_in_dispute_votes" },
      onEvent,
    )
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "check_ins" }, onEvent)
    .subscribe();
}

function supabaseRealtimeAdapter(client: SupabaseClient): TimelineRealtimeClientLike {
  return {
    subscribeClub(clubId: string, onEvent: () => void) {
      const channel = subscribeClubRealtimeChannel(client, clubId, onEvent);
      return {
        unsubscribe: async () => {
          const status = await client.removeChannel(channel);
          if (status === "error") throw new Error("Failed to close Club Timeline Realtime channel");
        },
      };
    },
  };
}

function defaultRealtimeFactory(): TimelineRealtimeClientLike | null {
  const client = createSupabaseBrowserClient();
  return client === null ? null : supabaseRealtimeAdapter(client);
}

interface ChannelRegistryEntry {
  readonly listeners: Set<() => void>;
  readonly subscription: TimelineRealtimeSubscription;
}

function makeUnsubscribe(input: {
  readonly clubId: string;
  readonly onChange: () => void;
  readonly active: Map<string, ChannelRegistryEntry>;
  readonly entry: ChannelRegistryEntry;
  readonly onRealtimeError?: ((error: unknown) => void) | undefined;
}): () => void {
  return () => {
    input.entry.listeners.delete(input.onChange);
    if (input.entry.listeners.size > 0) return;
    input.active.delete(input.clubId);
    void input.entry.subscription.unsubscribe().catch((err: unknown) => {
      input.onRealtimeError?.(err);
    });
  };
}

function createRefCountedSubscriber(options: BrowserClubTimelineGatewayOptions = {}) {
  const getClient = options.realtimeClientFactory ?? defaultRealtimeFactory;
  const active = new Map<string, ChannelRegistryEntry>();

  return (clubId: string, onChange: () => void): (() => void) => {
    const existing = active.get(clubId);
    if (existing !== undefined) {
      existing.listeners.add(onChange);
      return makeUnsubscribe({
        clubId,
        onChange,
        active,
        entry: existing,
        onRealtimeError: options.onRealtimeError,
      });
    }
    const client = getClient();
    if (client === null) return () => {};
    const listeners = new Set<() => void>([onChange]);
    const subscription = client.subscribeClub(clubId, () => {
      for (const listener of [...listeners]) listener();
    });
    const entry = { listeners, subscription };
    active.set(clubId, entry);
    return makeUnsubscribe({
      clubId,
      onChange,
      active,
      entry,
      onRealtimeError: options.onRealtimeError,
    });
  };
}

/** Creates the production browser Club Timeline API and Realtime client. */
export function createBrowserClubTimelineGateway(
  options?: BrowserClubTimelineGatewayOptions,
): BrowserClubTimelineGateway {
  return {
    getTimeline,
    sendChatMessage,
    toggleReaction,
    addComment,
    openDispute,
    voteDispute,
    resolveDispute,
    subscribeClubTimeline: createRefCountedSubscriber(options),
  };
}
