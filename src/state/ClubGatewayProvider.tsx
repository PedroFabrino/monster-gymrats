"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type {
  BrowserChallengeGateway,
  BrowserClubGateway,
  BrowserClubTimelineGateway,
} from "@/application/ports";
import { createBrowserChallengeGateway } from "@/infrastructure/challenge-client-gateway";
import { createBrowserClubGateway } from "@/infrastructure/club-client-gateway";
import { createBrowserClubTimelineGateway } from "@/infrastructure/club-timeline-client-gateway";

interface ClubGatewayContextValue {
  readonly gateway: BrowserClubGateway;
  readonly timelineGateway: BrowserClubTimelineGateway;
  readonly challengeGateway: BrowserChallengeGateway;
  readonly revision: number;
  readonly timelineRevision: number;
  readonly challengeRevision: number;
  readonly invalidateClubs: () => void;
  readonly invalidateTimeline: () => void;
  readonly invalidateChallenges: () => void;
}

const ClubGatewayContext = createContext<ClubGatewayContextValue | null>(null);

function useRevisionCounter() {
  const [revision, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((r) => r + 1), []);
  return [revision, bump] as const;
}

function useActiveGateways(input: {
  readonly gateway?: BrowserClubGateway;
  readonly timelineGateway?: BrowserClubTimelineGateway;
  readonly challengeGateway?: BrowserChallengeGateway;
}) {
  const gateway = useMemo(() => input.gateway ?? createBrowserClubGateway(), [input.gateway]);
  const timelineGateway = useMemo(
    () => input.timelineGateway ?? createBrowserClubTimelineGateway(),
    [input.timelineGateway],
  );
  const challengeGateway = useMemo(
    () => input.challengeGateway ?? createBrowserChallengeGateway(),
    [input.challengeGateway],
  );
  return { gateway, timelineGateway, challengeGateway };
}

function useClubGatewayContextValue(input: {
  readonly gateway?: BrowserClubGateway;
  readonly timelineGateway?: BrowserClubTimelineGateway;
  readonly challengeGateway?: BrowserChallengeGateway;
}): ClubGatewayContextValue {
  const gw = useActiveGateways(input);
  const [revision, invalidateClubs] = useRevisionCounter();
  const [timelineRevision, invalidateTimeline] = useRevisionCounter();
  const [challengeRevision, invalidateChallenges] = useRevisionCounter();
  return useMemo(
    () => ({
      ...gw,
      revision,
      timelineRevision,
      challengeRevision,
      invalidateClubs,
      invalidateTimeline,
      invalidateChallenges,
    }),
    [
      gw,
      revision,
      timelineRevision,
      challengeRevision,
      invalidateClubs,
      invalidateTimeline,
      invalidateChallenges,
    ],
  );
}

/** Provides browser Club, Club Timeline, and Challenge API operations inside client trees. */
export function ClubGatewayProvider(props: {
  readonly children: ReactNode;
  readonly gateway?: BrowserClubGateway;
  readonly timelineGateway?: BrowserClubTimelineGateway;
  readonly challengeGateway?: BrowserChallengeGateway;
}) {
  const value = useClubGatewayContextValue(props);
  return <ClubGatewayContext.Provider value={value}>{props.children}</ClubGatewayContext.Provider>;
}

function useClubGatewayContext(): ClubGatewayContextValue {
  const ctx = useContext(ClubGatewayContext);
  if (ctx === null) throw new Error("Must be used inside ClubGatewayProvider");
  return ctx;
}

/** Reads the BrowserClubGateway inside ClubGatewayProvider. */
export function useClubGateway(): BrowserClubGateway {
  return useClubGatewayContext().gateway;
}

/** Reads Club invalidation revision and trigger inside ClubGatewayProvider. */
export function useClubInvalidation(): {
  readonly revision: number;
  readonly invalidateClubs: () => void;
} {
  const ctx = useClubGatewayContext();
  return { revision: ctx.revision, invalidateClubs: ctx.invalidateClubs };
}

/** Reads the BrowserClubTimelineGateway inside ClubGatewayProvider. */
export function useClubTimelineGateway(): BrowserClubTimelineGateway {
  return useClubGatewayContext().timelineGateway;
}

/** Reads Club Timeline invalidation revision and trigger inside ClubGatewayProvider. */
export function useClubTimelineInvalidation(): {
  readonly timelineRevision: number;
  readonly invalidateTimeline: () => void;
} {
  const ctx = useClubGatewayContext();
  return {
    timelineRevision: ctx.timelineRevision,
    invalidateTimeline: ctx.invalidateTimeline,
  };
}

/** Reads the BrowserChallengeGateway inside ClubGatewayProvider. */
export function useChallengeGateway(): BrowserChallengeGateway {
  return useClubGatewayContext().challengeGateway;
}

/** Reads Challenge invalidation revision and trigger inside ClubGatewayProvider. */
export function useChallengeInvalidation(): {
  readonly challengeRevision: number;
  readonly invalidateChallenges: () => void;
} {
  const ctx = useClubGatewayContext();
  return {
    challengeRevision: ctx.challengeRevision,
    invalidateChallenges: ctx.invalidateChallenges,
  };
}
