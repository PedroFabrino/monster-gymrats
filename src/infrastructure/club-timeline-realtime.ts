import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { TimelineChangeScope } from "@/application/club-timeline-ports";
import { createSupabaseBrowserClient } from "./supabase/browser-client";

export interface TimelineRealtimeSubscription {
  unsubscribe(): Promise<void>;
}

export interface TimelineRealtimeClientLike {
  subscribeClub(
    clubId: string,
    onEvent: (scope: TimelineChangeScope) => void,
  ): TimelineRealtimeSubscription;
}

const TABLE_SCOPE: Readonly<Record<string, TimelineChangeScope>> = {
  club_messages: "timeline",
  check_in_reactions: "timeline",
  check_in_comments: "timeline",
  group_shares: "standings",
  check_in_disputes: "standings",
  check_in_dispute_votes: "standings",
  check_ins: "standings",
};

/** Maps a watched Realtime table to how much cached Club state its changes can affect. */
export function scopeForRealtimeTable(table: string): TimelineChangeScope {
  return TABLE_SCOPE[table] ?? "standings";
}

type Emit = (scope: TimelineChangeScope) => void;

function watchClubRows(channel: RealtimeChannel, clubId: string, emit: Emit): RealtimeChannel {
  return channel
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "club_messages", filter: `club_id=eq.${clubId}` },
      () => emit(scopeForRealtimeTable("club_messages")),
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
        emit(scopeForRealtimeTable("group_shares"));
      },
    );
}

function watchCheckInRows(channel: RealtimeChannel, emit: Emit): RealtimeChannel {
  const onTable = (table: string) => () => emit(scopeForRealtimeTable(table));
  return channel
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "check_in_reactions" },
      onTable("check_in_reactions"),
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "check_in_comments" },
      onTable("check_in_comments"),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "check_in_disputes" },
      onTable("check_in_disputes"),
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "check_in_dispute_votes" },
      onTable("check_in_dispute_votes"),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "check_ins" },
      onTable("check_ins"),
    );
}

function subscribeClubRealtimeChannel(client: SupabaseClient, clubId: string, emit: Emit) {
  const channel = client.channel(`club-timeline:${clubId}`);
  return watchCheckInRows(watchClubRows(channel, clubId, emit), emit).subscribe();
}

function supabaseRealtimeAdapter(client: SupabaseClient): TimelineRealtimeClientLike {
  return {
    subscribeClub(clubId: string, onEvent: (scope: TimelineChangeScope) => void) {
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

export function defaultRealtimeFactory(): TimelineRealtimeClientLike | null {
  const client = createSupabaseBrowserClient();
  return client === null ? null : supabaseRealtimeAdapter(client);
}
