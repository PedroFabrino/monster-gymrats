"use client";

import { useEffect, useMemo, useState } from "react";
import type { ClubTimelineOutcome } from "@/application/ports";
import type { ClubTimelineView, TimelineCheckInView } from "@/domain/timeline";
import { pickSafeHttpUrl } from "@/domain/url";
import type { CheckIn, Member } from "@/types/domain";
import { resolvePersonalGate, SERVICE_NOT_CONFIGURED_MESSAGE } from "./analytics-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import {
  useChallengeInvalidation,
  useClubInvalidation,
  useClubTimelineGateway,
  useClubTimelineInvalidation,
} from "./ClubGatewayProvider";
import { activeMemberId } from "./clubs-state";
import { clubFeed, type FeedItem } from "./selectors";
export { useClubTimelineActions } from "./club-timeline-actions";

export type DisplayTimelineItem =
  | {
      readonly kind: "check_in";
      readonly id: string;
      readonly postedAt: string;
      readonly checkIn: CheckIn;
      readonly photoUrl: string | null;
    }
  | {
      readonly kind: "chat";
      readonly id: string;
      readonly postedAt: string;
      readonly memberId: string;
      readonly body: string;
    }
  | {
      readonly kind: "system";
      readonly id: string;
      readonly postedAt: string;
      readonly body: string;
    };

export interface ClubTimelineState {
  readonly mode: "preview" | "loading" | "error" | "ready";
  readonly error: string | null;
  readonly items: readonly DisplayTimelineItem[];
  readonly members: readonly Member[];
  readonly nowIso: string;
  readonly meId: string;
}

export function toDisplayCheckIn(view: TimelineCheckInView): CheckIn {
  return {
    id: view.id,
    memberId: view.memberId,
    brand: view.brand,
    flavorId: view.flavorId === "" ? null : view.flavorId,
    requestedFlavorName: view.requestedFlavorName,
    volumeMl: view.volumeMl,
    rating: view.rating ?? 5,
    priceCents: view.priceCents,
    caption: view.caption,
    consumedAt: view.consumedAt,
    postedAt: view.postedAt,
    ...(view.exifCapturedAt === null ? {} : { exifCapturedAt: view.exifCapturedAt }),
    retroactive: view.retroactive,
    unverified: view.unverified,
    status: view.status,
    scene: "gym",
    reactions: view.reactions,
    comments: view.comments,
    dispute: view.dispute,
  };
}

function mapLiveTimelineItems(timeline: ClubTimelineView): readonly DisplayTimelineItem[] {
  return timeline.items.map((item) => {
    if (item.kind !== "check_in") return item;
    return {
      kind: "check_in",
      id: item.id,
      postedAt: item.postedAt,
      checkIn: toDisplayCheckIn(item.checkIn),
      photoUrl: pickSafeHttpUrl(item.checkIn.photoUrl),
    };
  });
}

function mapPreviewItems(feed: readonly FeedItem[]): readonly DisplayTimelineItem[] {
  return feed.map((item) => (item.kind === "check_in" ? { ...item, photoUrl: null } : item));
}

function useLiveTimelineSubscription(shouldSubscribe: boolean, clubId: string | null) {
  const gateway = useClubTimelineGateway();
  const { timelineRevision, invalidateTimeline } = useClubTimelineInvalidation();
  const { invalidateClubs } = useClubInvalidation();
  const { invalidateChallenges } = useChallengeInvalidation();

  useEffect(() => {
    if (!shouldSubscribe || clubId === null) return undefined;
    return gateway.subscribeClubTimeline(clubId, () => {
      invalidateTimeline();
      invalidateClubs();
      invalidateChallenges();
    });
  }, [shouldSubscribe, clubId, gateway, invalidateTimeline, invalidateClubs, invalidateChallenges]);

  return { gateway, timelineRevision };
}

function useLiveTimelineFetch(input: {
  readonly shouldFetch: boolean;
  readonly baseKey: string;
  readonly clubId: string | null;
}) {
  const { gateway, timelineRevision } = useLiveTimelineSubscription(
    input.shouldFetch,
    input.clubId,
  );
  const [liveNowIso, setLiveNowIso] = useState(() => new Date().toISOString());
  const [settled, setSettled] = useState<{
    readonly key: string;
    readonly outcome: ClubTimelineOutcome;
  } | null>(null);

  useEffect(() => {
    if (!input.shouldFetch || input.clubId === null) return undefined;
    const controller = new AbortController();
    void gateway
      .getTimeline(input.clubId, controller.signal)
      .then((outcome) => {
        if (controller.signal.aborted) return;
        setLiveNowIso(new Date().toISOString());
        setSettled({ key: input.baseKey, outcome });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setSettled({
            key: input.baseKey,
            outcome: { ok: false, message: "Network error loading Club Timeline" },
          });
        }
      });
    return () => controller.abort();
  }, [input.shouldFetch, input.baseKey, input.clubId, timelineRevision, gateway]);

  return { settled, liveNowIso };
}

function blankTimelineState(
  mode: "loading" | "error",
  error: string | null,
  ctx: { readonly nowIso: string; readonly meId: string },
): ClubTimelineState {
  return { mode, error, items: [], members: [], nowIso: ctx.nowIso, meId: ctx.meId };
}

export function resolveLiveOutcomeState(input: {
  readonly gate: ReturnType<typeof resolvePersonalGate>;
  readonly authError: string | null;
  readonly baseKey: string;
  readonly settled: { readonly key: string; readonly outcome: ClubTimelineOutcome } | null;
  readonly liveNowIso: string;
  readonly meId: string;
}): ClubTimelineState {
  const meta = { nowIso: input.liveNowIso, meId: input.meId };
  if (input.gate === "unavailable") {
    return blankTimelineState("error", SERVICE_NOT_CONFIGURED_MESSAGE, meta);
  }
  if (input.gate === "auth_error" || input.gate === "unauthenticated") {
    return blankTimelineState(
      "error",
      input.authError ?? "Sign in to view this Club Timeline",
      meta,
    );
  }
  if (input.gate === "loading" || input.settled === null || input.settled.key !== input.baseKey) {
    return blankTimelineState("loading", null, meta);
  }
  if (!input.settled.outcome.ok) {
    return blankTimelineState("error", input.settled.outcome.message, meta);
  }
  return {
    mode: "ready",
    error: null,
    items: mapLiveTimelineItems(input.settled.outcome.timeline),
    members: input.settled.outcome.timeline.members,
    nowIso: input.liveNowIso,
    meId: input.meId,
  };
}

function buildPreviewTimelineState(
  state: ReturnType<typeof useAppState>["state"],
  items: readonly DisplayTimelineItem[],
  meId: string,
): ClubTimelineState {
  return {
    mode: "preview",
    error: null,
    items,
    members: state.members,
    nowIso: state.nowIso,
    meId,
  };
}

/** Loads unified Club Timeline items, members, and Realtime updates in live or preview mode. */
export function useClubTimeline(clubId: string | null): ClubTimelineState {
  const { state } = useAppState();
  const auth = useAuth();
  const meId = activeMemberId({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const gate = resolvePersonalGate({
    authStatus: auth.status,
    configured: auth.configured,
    enabled: clubId !== null && clubId.length > 0,
  });
  const baseKey = `timeline:${meId}:${clubId ?? ""}`;
  const { settled, liveNowIso } = useLiveTimelineFetch({
    shouldFetch: gate === "fetch",
    baseKey,
    clubId,
  });
  const previewItems = useMemo(
    () => (clubId === null ? [] : mapPreviewItems(clubFeed(state, clubId))),
    [clubId, state],
  );
  if (gate === "preview") return buildPreviewTimelineState(state, previewItems, meId);
  return resolveLiveOutcomeState({
    gate,
    authError: auth.error,
    baseKey,
    settled,
    liveNowIso,
    meId,
  });
}
