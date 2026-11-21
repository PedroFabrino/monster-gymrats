"use client";

import { useEffect, useMemo, useState } from "react";
import type { ClubTimelineOutcome } from "@/application/ports";
import type { ClubTimelineView, TimelineCheckInView } from "@/domain/timeline";
import { pickSafeHttpUrl } from "@/domain/url";
import type { CheckIn, Member, ReactionKind } from "@/types/domain";
import { resolvePersonalGate } from "./analytics-state";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import { useClubTimelineGateway, useClubTimelineInvalidation } from "./ClubGatewayProvider";
import { activeMemberId } from "./clubs-state";
import { clubFeed, type FeedItem } from "./selectors";
import { useUi } from "./UiProvider";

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
    dispute: null,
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

  useEffect(() => {
    if (!shouldSubscribe || clubId === null) return undefined;
    return gateway.subscribeClubTimeline(clubId, invalidateTimeline);
  }, [shouldSubscribe, clubId, gateway, invalidateTimeline]);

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

async function runTimelineGatewayCall(
  task: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>,
  onDone: () => void,
  onError: (message: string) => void,
): Promise<string | null> {
  try {
    const res = await task();
    if (!res.ok) {
      onError(res.message);
      return res.message;
    }
    onDone();
    return null;
  } catch {
    onError("Network error updating Club Timeline");
    return "Network error updating Club Timeline";
  }
}

interface TimelineActionsDeps {
  readonly clubId: string | null;
  readonly configured: boolean;
  readonly gateway: ReturnType<typeof useClubTimelineGateway>;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateTimeline: () => void;
  readonly showToast: (msg: string) => void;
}

async function sendChatAction(deps: TimelineActionsDeps, raw: string): Promise<string | null> {
  const body = raw.trim();
  if (body === "" || deps.clubId === null) return null;
  if (!deps.configured) {
    deps.dispatch({ type: "send_chat", clubId: deps.clubId, body });
    return null;
  }
  const cid = deps.clubId;
  return runTimelineGatewayCall(
    () => deps.gateway.sendChatMessage(cid, body),
    deps.invalidateTimeline,
    deps.showToast,
  );
}

async function addCommentAction(
  deps: TimelineActionsDeps,
  checkInId: string,
  raw: string,
): Promise<string | null> {
  const body = raw.trim();
  if (body === "") return null;
  if (!deps.configured) {
    deps.dispatch({ type: "add_comment", checkInId, body });
    return null;
  }
  if (deps.clubId === null) return "Club ID is required";
  const cid = deps.clubId;
  return runTimelineGatewayCall(
    () => deps.gateway.addComment({ clubId: cid, checkInId, body }),
    deps.invalidateTimeline,
    deps.showToast,
  );
}

/** Provides interactive chat, emoji reaction, and comment mutations for a Club Timeline. */
export function useClubTimelineActions(clubId: string | null) {
  const { dispatch } = useAppState();
  const { configured } = useAuth();
  const gateway = useClubTimelineGateway();
  const { invalidateTimeline } = useClubTimelineInvalidation();
  const { showToast } = useUi();
  const deps: TimelineActionsDeps = {
    clubId,
    configured,
    gateway,
    dispatch,
    invalidateTimeline,
    showToast,
  };
  const toggleReaction = async (checkInId: string, kind: ReactionKind): Promise<void> => {
    if (!configured) return dispatch({ type: "toggle_reaction", checkInId, kind });
    if (clubId === null) return showToast("Club ID is required");
    await runTimelineGatewayCall(
      () => gateway.toggleReaction({ clubId, checkInId, kind }),
      invalidateTimeline,
      showToast,
    );
  };
  return {
    sendChat: (raw: string) => sendChatAction(deps, raw),
    toggleReaction,
    addComment: (checkInId: string, raw: string) => addCommentAction(deps, checkInId, raw),
  };
}
